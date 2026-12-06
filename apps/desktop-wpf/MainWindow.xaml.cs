using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

namespace PhoneBox.Desktop;

public partial class MainWindow : Window
{
    private const string PairingOrigin = "http://127.0.0.1:8788";
    private readonly HttpClient httpClient = new() { Timeout = TimeSpan.FromSeconds(12) };
    private readonly DispatcherTimer expiryTimer = new() { Interval = TimeSpan.FromSeconds(1) };
    private readonly DispatcherTimer pairingStatusTimer = new() { Interval = TimeSpan.FromSeconds(2) };
    private readonly StringBuilder serviceOutput = new();
    private readonly object serviceOutputLock = new();
    private Process? serviceProcess;
    private long expiresAt;
    private bool isGenerating;
    private bool isCheckingPairingStatus;
    private bool qrGenerated;

    public MainWindow()
    {
        InitializeComponent();
        Loaded += MainWindow_Loaded;
        Closing += MainWindow_Closing;
        expiryTimer.Tick += ExpiryTimer_Tick;
        pairingStatusTimer.Tick += PairingStatusTimer_Tick;
    }

    private async void MainWindow_Loaded(object sender, RoutedEventArgs e)
    {
        GenerateButton.IsEnabled = false;
        SetServiceStatus("Starting QR service", Colors.Gray, "Preparing the local pairing service…");
        try
        {
            await EnsurePairingServiceAsync();
            SetServiceStatus("QR service ready", Color.FromRgb(85, 214, 164), "Choose a connection method, then generate a QR code.");
        }
        catch (Exception exception)
        {
            SetServiceStatus("QR service unavailable", Color.FromRgb(255, 133, 133), exception.Message);
        }
        finally
        {
            GenerateButton.IsEnabled = true;
        }
    }

    private void TransportOption_Checked(object sender, RoutedEventArgs e)
    {
        if (WifiFields is null || WifiOption is null) return;
        WifiFields.Visibility = WifiOption.IsChecked == true ? Visibility.Visible : Visibility.Collapsed;
    }

    private async void GenerateButton_Click(object sender, RoutedEventArgs e)
    {
        if (isGenerating) return;
        isGenerating = true;
        pairingStatusTimer.Stop();
        GenerateButton.IsEnabled = false;
        GenerateButton.Content = "Creating your QR…";
        SetMessage("Generating a private, single-use code.", Colors.Gray);

        try
        {
            await EnsurePairingServiceAsync();
            var transport = WifiOption.IsChecked == true ? "wifi" : "usb";
            var options = transport == "wifi"
                ? new PairingOptions("wifi", PublicUrlBox.Text.Trim())
                : new PairingOptions("usb", null);
            using var response = await httpClient.PostAsJsonAsync($"{PairingOrigin}/api/pairing", options);
            var result = await response.Content.ReadFromJsonAsync<PairingResponse>();
            if (!response.IsSuccessStatusCode)
            {
                throw new InvalidOperationException(result?.Error ?? $"Pairing request failed ({(int)response.StatusCode}).");
            }
            if (string.IsNullOrWhiteSpace(result?.QrDataUrl) || result.ExpiresAt is null)
            {
                throw new InvalidOperationException("The pairing service returned an incomplete QR response.");
            }

            QrImage.Source = DecodeQrImage(result.QrDataUrl);
            QrPlaceholderIcon.Text = "QR";
            QrPlaceholderText.Text = "Your QR code will appear here";
            QrImage.Visibility = Visibility.Visible;
            QrPlaceholder.Visibility = Visibility.Collapsed;
            expiresAt = result.ExpiresAt.Value;
            qrGenerated = true;
            UpdateExpiry();
            expiryTimer.Start();
            pairingStatusTimer.Start();
            SetMessage("Scan in DeskBox: Settings > Scan desktop QR.", Color.FromRgb(85, 214, 164));
        }
        catch (Exception exception)
        {
            SetMessage(exception.Message, Color.FromRgb(255, 133, 133));
        }
        finally
        {
            isGenerating = false;
            GenerateButton.IsEnabled = true;
            GenerateButton.Content = qrGenerated ? "Generate a new QR" : "Generate secure QR";
            if (qrGenerated) pairingStatusTimer.Start();
        }
    }

    private void SetServiceStatus(string title, Color color, string message)
    {
        var brush = new SolidColorBrush(color);
        ServiceStatusText.Text = title;
        ServiceStatusText.Foreground = brush;
        ServiceIndicator.Fill = brush;
        SetMessage(message, color);
    }

    private void SetMessage(string message, Color color)
    {
        StatusText.Text = message;
        StatusText.Foreground = new SolidColorBrush(color);
        StatusIndicator.Fill = new SolidColorBrush(color);
    }

    private async Task EnsurePairingServiceAsync()
    {
        if (await IsPairingServiceAvailableAsync()) return;

        var repositoryRoot = FindRepositoryRoot();
        var serverScript = Path.Combine(repositoryRoot, "apps", "desktop-app", "dist", "server.js");
        if (!File.Exists(serverScript))
        {
            throw new InvalidOperationException("Build the desktop pairing service first: corepack pnpm --dir apps/desktop-app build");
        }

        var startInfo = new ProcessStartInfo
        {
            FileName = ResolveNodeExecutable(),
            WorkingDirectory = repositoryRoot,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true
        };
        startInfo.ArgumentList.Add(serverScript);
        startInfo.Environment["PHONEBOX_DESKTOP_NO_BROWSER"] = "1";
        startInfo.Environment.Remove("PHONEBOX_TOKEN");
        startInfo.Environment.Remove("PHONEBOX_TLS_KEY");
        startInfo.Environment.Remove("PHONEBOX_TLS_CERT");
        var process = Process.Start(startInfo)
            ?? throw new InvalidOperationException("Unable to start the local pairing service.");
        serviceProcess = process;
        process.OutputDataReceived += (_, e) => AppendServiceOutput(e.Data);
        process.ErrorDataReceived += (_, e) => AppendServiceOutput(e.Data);
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();

        var stopwatch = Stopwatch.StartNew();
        while (stopwatch.Elapsed < TimeSpan.FromSeconds(12))
        {
            if (process.HasExited)
            {
                process.WaitForExit();
                var output = ReadServiceOutput();
                throw new InvalidOperationException(
                    $"The pairing service exited with code {process.ExitCode}. Check that Node.js and desktop dependencies are installed.{Environment.NewLine}{output}");
            }
            if (await IsPairingServiceAvailableAsync()) return;
            await Task.Delay(250);
        }
        throw new InvalidOperationException("The local pairing service did not start. Check that Node.js is installed and port 8788 is available.");
    }

    private static string ResolveNodeExecutable()
    {
        var configuredExecutable = Environment.GetEnvironmentVariable("PHONEBOX_NODE_EXECUTABLE");
        if (!string.IsNullOrWhiteSpace(configuredExecutable)) return configuredExecutable;

        var herdNvmRoot = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
            ".config",
            "herd",
            "bin",
            "nvm");
        if (Directory.Exists(herdNvmRoot))
        {
            var node20 = Directory.EnumerateDirectories(herdNvmRoot, "v20.*")
                .Select(directory => new
                {
                    Executable = Path.Combine(directory, "node.exe"),
                    VersionText = Path.GetFileName(directory).TrimStart('v')
                })
                .Where(candidate =>
                    File.Exists(candidate.Executable) &&
                    Version.TryParse(candidate.VersionText, out _))
                .OrderByDescending(candidate => Version.Parse(candidate.VersionText))
                .Select(candidate => candidate.Executable)
                .FirstOrDefault();
            if (node20 is not null) return node20;
        }

        return "node.exe";
    }

    private void AppendServiceOutput(string? line)
    {
        if (string.IsNullOrWhiteSpace(line)) return;
        lock (serviceOutputLock)
        {
            serviceOutput.AppendLine(line);
        }
    }

    private string ReadServiceOutput()
    {
        lock (serviceOutputLock)
        {
            return serviceOutput.ToString().Trim();
        }
    }

    private async Task<bool> IsPairingServiceAvailableAsync()
    {
        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(1));
            using var response = await httpClient.GetAsync(PairingOrigin, timeout.Token);
            return response.IsSuccessStatusCode;
        }
        catch (HttpRequestException)
        {
            return false;
        }
        catch (TaskCanceledException)
        {
            return false;
        }
    }

    private static string FindRepositoryRoot()
    {
        var candidates = new[] { AppContext.BaseDirectory, Environment.CurrentDirectory };
        foreach (var candidate in candidates)
        {
            var directory = new DirectoryInfo(candidate);
            while (directory is not null)
            {
                if (File.Exists(Path.Combine(directory.FullName, "apps", "desktop-app", "dist", "server.js")))
                {
                    return directory.FullName;
                }
                directory = directory.Parent;
            }
        }
        throw new InvalidOperationException("Could not locate the DeskBox project. Run this app from the project folder.");
    }

    private static BitmapImage DecodeQrImage(string dataUrl)
    {
        const string prefix = "data:image/png;base64,";
        if (!dataUrl.StartsWith(prefix, StringComparison.Ordinal))
        {
            throw new InvalidOperationException("The pairing service returned an unsupported QR image.");
        }
        var imageBytes = Convert.FromBase64String(dataUrl[prefix.Length..]);
        using var stream = new MemoryStream(imageBytes);
        var image = new BitmapImage();
        image.BeginInit();
        image.CacheOption = BitmapCacheOption.OnLoad;
        image.StreamSource = stream;
        image.EndInit();
        image.Freeze();
        return image;
    }

    private void ExpiryTimer_Tick(object? sender, EventArgs e) => UpdateExpiry();

    private async void PairingStatusTimer_Tick(object? sender, EventArgs e)
    {
        if (!qrGenerated || isCheckingPairingStatus) return;
        isCheckingPairingStatus = true;
        try
        {
            using var response = await httpClient.GetAsync($"{PairingOrigin}/api/pairing/status");
            if (!response.IsSuccessStatusCode)
            {
                throw new InvalidOperationException($"Pairing status check failed ({(int)response.StatusCode}).");
            }

            var status = await response.Content.ReadFromJsonAsync<PairingStatusResponse>()
                ?? throw new InvalidOperationException("The pairing service returned an empty status response.");
            if (status.Paired)
            {
                CompletePairing();
                return;
            }
            SetMessage("Waiting for your phone to pair.", Colors.Gray);
        }
        catch (HttpRequestException exception)
        {
            SetMessage($"Could not check pairing status: {exception.Message}", Color.FromRgb(255, 133, 133));
        }
        catch (TaskCanceledException exception)
        {
            SetMessage($"Pairing status check timed out: {exception.Message}", Color.FromRgb(255, 133, 133));
        }
        catch (System.Text.Json.JsonException exception)
        {
            SetMessage($"Invalid pairing status response: {exception.Message}", Color.FromRgb(255, 133, 133));
        }
        catch (InvalidOperationException exception)
        {
            SetMessage(exception.Message, Color.FromRgb(255, 133, 133));
        }
        finally
        {
            isCheckingPairingStatus = false;
        }
    }

    private void CompletePairing()
    {
        pairingStatusTimer.Stop();
        expiryTimer.Stop();
        qrGenerated = false;
        QrImage.Source = null;
        QrImage.Visibility = Visibility.Collapsed;
        QrPlaceholderIcon.Text = "OK";
        QrPlaceholderText.Text = "Phone paired successfully.";
        QrPlaceholder.Visibility = Visibility.Visible;
        ExpiryText.Text = "Paired successfully";
        ExpiryText.Foreground = (Brush)FindResource("AccentBrush");
        ExpiryProgress.Value = 0;
        GenerateButton.Content = "Pair another phone";
        SetMessage("Phone paired successfully.", Color.FromRgb(85, 214, 164));
    }

    private void UpdateExpiry()
    {
        var remaining = Math.Max(0, expiresAt - DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        var seconds = (int)Math.Ceiling(remaining / 1000d);
        ExpiryProgress.Value = Math.Min(120, remaining / 1000d);
        if (seconds == 0)
        {
            pairingStatusTimer.Stop();
            ExpiryText.Text = "QR expired — generate a new one";
            ExpiryText.Foreground = (Brush)FindResource("ErrorBrush");
            QrImage.Source = null;
            QrImage.Visibility = Visibility.Collapsed;
            QrPlaceholderIcon.Text = "QR";
            QrPlaceholderText.Text = "QR expired. Generate a new one.";
            QrPlaceholder.Visibility = Visibility.Visible;
            qrGenerated = false;
            GenerateButton.Content = "Generate secure QR";
            expiryTimer.Stop();
            SetMessage("The pairing QR expired. Generate a new one.", Color.FromRgb(255, 133, 133));
            return;
        }
        ExpiryText.Foreground = (Brush)FindResource("AccentBrush");
        ExpiryText.Text = $"Expires in {seconds / 60}:{seconds % 60:00}";
    }

    private void MainWindow_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        expiryTimer.Stop();
        pairingStatusTimer.Stop();
        httpClient.Dispose();
        if (serviceProcess is { HasExited: false })
        {
            serviceProcess.Kill(entireProcessTree: true);
        }
        serviceProcess?.Dispose();
    }

    private sealed record PairingOptions(
        [property: JsonPropertyName("transport")] string Transport,
        [property: JsonPropertyName("publicUrl")] string? PublicUrl);

    private sealed record PairingResponse(
        [property: JsonPropertyName("qrDataUrl")] string? QrDataUrl,
        [property: JsonPropertyName("expiresAt")] long? ExpiresAt,
        [property: JsonPropertyName("error")] string? Error);

    private sealed record PairingStatusResponse(
        [property: JsonPropertyName("paired")] bool Paired);
}
