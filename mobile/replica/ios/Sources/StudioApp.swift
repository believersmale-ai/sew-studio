import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = StudioController()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }
}

final class StudioController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    private let burgundy = UIColor(red: 128/255, green: 0, blue: 32/255, alpha: 1)
    private var downloadDirectories = [ObjectIdentifier: URL]()
    private var downloadFiles = [ObjectIdentifier: URL]()
    private let progress = UIActivityIndicatorView(style: .medium)
    private lazy var studio: WKWebView = {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.allowsInlineMediaPlayback = true
        let web = WKWebView(frame: .zero, configuration: config)
        web.allowsBackForwardNavigationGestures = true
        web.navigationDelegate = self
        web.uiDelegate = self
        web.translatesAutoresizingMaskIntoConstraints = false
        return web
    }()
    private lazy var retry: UIButton = {
        var style = UIButton.Configuration.filled()
        style.title = "Reconnect to Studio"
        style.baseBackgroundColor = burgundy
        style.contentInsets = .init(top: 12, leading: 20, bottom: 12, trailing: 20)
        let button = UIButton(configuration: style)
        button.addTarget(self, action: #selector(connect), for: .touchUpInside)
        button.translatesAutoresizingMaskIntoConstraints = false
        button.isHidden = true
        return button
    }()

    override func viewDidLoad() {
        super.viewDidLoad()
        // Work with the live web UI; don't add a second header or navigation.
        view.backgroundColor = .white
        overrideUserInterfaceStyle = .light
        view.addSubview(studio)
        view.addSubview(retry)
        progress.color = burgundy
        progress.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(progress)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            studio.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            studio.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            studio.topAnchor.constraint(equalTo: safe.topAnchor),
            studio.bottomAnchor.constraint(equalTo: safe.bottomAnchor),
            retry.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
            retry.centerYAnchor.constraint(equalTo: safe.centerYAnchor),
            progress.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
            progress.centerYAnchor.constraint(equalTo: safe.centerYAnchor)
        ])
        connect()
    }

    @objc private func connect() {
        retry.isHidden = true
        studio.isHidden = false
        progress.startAnimating()
        studio.load(URLRequest(url: StudioOrigin.entry, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 25))
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if action.targetFrame?.isMainFrame == false {
            // Preserve embedded HTTPS training content without granting it a bridge.
            decisionHandler(url.scheme?.lowercased() == "https" || url.absoluteString == "about:blank" ? .allow : .cancel)
            return
        }
        if action.shouldPerformDownload && StudioOrigin.isFileFromStudio(url),
           action.sourceFrame.request.url.map(StudioOrigin.isStudio) == true {
            decisionHandler(.download)
        } else if StudioOrigin.isStudio(url) {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
            if action.navigationType == .linkActivated && StudioOrigin.isExternalLink(url) {
                UIApplication.shared.open(url)
            }
        }
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if action.targetFrame == nil, let url = action.request.url, StudioOrigin.isStudio(url),
           action.request.httpMethod == "GET" {
            webView.load(action.request)
        }
        return nil
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        guard response.isForMainFrame else { decisionHandler(.allow); return }
        guard let url = response.response.url, StudioOrigin.isStudio(url) else { decisionHandler(.cancel); return }
        let disposition = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition") ?? ""
        decisionHandler(!response.canShowMIMEType || disposition.lowercased().hasPrefix("attachment") ? .download : .allow)
    }

    // Required by existing live workflows, including stock edits and payment confirmations.
    private func canPresentDialog(_ frame: WKFrameInfo) -> Bool {
        frame.isMainFrame && frame.request.url.map(StudioOrigin.isStudio) == true
            && presentedViewController == nil && view.window != nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        guard canPresentDialog(frame) else { completionHandler(); return }
        let dialog = UIAlertController(title: "Sewsiness Studio", message: message, preferredStyle: .alert)
        dialog.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(dialog, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard canPresentDialog(frame) else { completionHandler(false); return }
        let dialog = UIAlertController(title: "Sewsiness Studio", message: message, preferredStyle: .alert)
        dialog.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        dialog.addAction(UIAlertAction(title: "Confirm", style: .default) { _ in completionHandler(true) })
        present(dialog, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
                 defaultText: String?, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (String?) -> Void) {
        guard canPresentDialog(frame) else { completionHandler(nil); return }
        let dialog = UIAlertController(title: "Sewsiness Studio", message: prompt, preferredStyle: .alert)
        dialog.addTextField { $0.text = defaultText }
        dialog.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(nil) })
        dialog.addAction(UIAlertAction(title: "Continue", style: .default) { [weak dialog] _ in
            completionHandler(dialog?.textFields?.first?.text)
        })
        present(dialog, animated: true)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        progress.stopAnimating()
    }

    private func showReconnect(_ error: Error? = nil) {
        if let error, (error as NSError).code == NSURLErrorCancelled { return }
        progress.stopAnimating()
        studio.isHidden = true
        retry.isHidden = false
        UIAccessibility.post(notification: .screenChanged, argument: retry)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        showReconnect(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        showReconnect(error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { showReconnect() }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        guard let source = response.url, StudioOrigin.isFileFromStudio(source) else { completionHandler(nil); return }
        let leaf = URL(fileURLWithPath: suggestedFilename).lastPathComponent
        guard !leaf.isEmpty, leaf != ".", leaf != "..", !leaf.contains("/") else { completionHandler(nil); return }
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false, attributes: [.protectionKey: FileProtectionType.complete])
            let file = folder.appendingPathComponent(leaf)
            let key = ObjectIdentifier(download)
            downloadDirectories[key] = folder
            downloadFiles[key] = file
            completionHandler(file)
        } catch { completionHandler(nil) }
    }

    func downloadDidFinish(_ download: WKDownload) {
        let key = ObjectIdentifier(download)
        guard let folder = downloadDirectories.removeValue(forKey: key),
              let file = downloadFiles.removeValue(forKey: key) else { return }
        guard presentedViewController == nil, view.window != nil else { try? FileManager.default.removeItem(at: folder); return }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: folder) }
        present(sheet, animated: true)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        let key = ObjectIdentifier(download)
        downloadFiles.removeValue(forKey: key)
        if let folder = downloadDirectories.removeValue(forKey: key) { try? FileManager.default.removeItem(at: folder) }
    }
}
