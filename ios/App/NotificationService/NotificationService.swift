import UserNotifications

// Joint l'image (clé « image », URL https envoyée par le serveur) à la notification.
class NotificationService: UNNotificationServiceExtension {
    private var contentHandler: ((UNNotificationContent) -> Void)?
    private var content: UNMutableNotificationContent?
    private var delivered = false

    private func deliver() {
        guard !delivered, let handler = contentHandler, let content = content else { return }
        delivered = true
        handler(content)
    }

    override func didReceive(_ request: UNNotificationRequest,
                             withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
        self.contentHandler = contentHandler
        content = request.content.mutableCopy() as? UNMutableNotificationContent

        guard let urlString = request.content.userInfo["image"] as? String,
              let url = URL(string: urlString), url.scheme == "https" else {
            deliver(); return
        }
        URLSession.shared.downloadTask(with: url) { [weak self] tmp, response, _ in
            guard let self = self else { return }
            defer { self.deliver() }
            guard let tmp = tmp, let content = self.content else { return }
            let mime = (response as? HTTPURLResponse)?.mimeType ?? ""
            let ext = mime.contains("png") ? "png" : (mime.contains("gif") ? "gif" : "jpg")
            let file = FileManager.default.temporaryDirectory
                .appendingPathComponent(UUID().uuidString + "." + ext)
            do {
                try FileManager.default.moveItem(at: tmp, to: file)
                let attachment = try UNNotificationAttachment(identifier: "image", url: file, options: nil)
                content.attachments = [attachment]
            } catch {}
        }.resume()
    }

    // iOS coupe l'extension au bout d'environ 30 s : on affiche la notification sans image.
    override func serviceExtensionTimeWillExpire() { deliver() }
}
