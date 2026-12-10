import UIKit
import Capacitor
import WebKit
import UserNotifications
import Singular
import GoogleMobileAds

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    // Avec le cycle de vie UIScene (obligatoire avec les SDK récents / iOS 27),
    // la fenêtre appartient au SceneDelegate, plus à l'AppDelegate.

    // --- Singular (attribution AppLovin / MMP) ---
    let kSingularAPIKey = "SINGULAR_API_KEY"
    let kSingularAPISecret = "SINGULAR_API_SECRET"

    // Construit un SingularConfig frais. Dans le SDK 12.x, les deep links
    // (openUrl / userActivity) et les launchOptions se passent PAR le config,
    // puis on (re)lance Singular.start(config).
    func makeSingularConfig() -> SingularConfig? {
        guard let config = SingularConfig(apiKey: kSingularAPIKey, andSecret: kSingularAPISecret) else {
            return nil
        }
        // On attend la réponse ATT (jusqu'à 5 min) avant d'envoyer l'install,
        // et on laisse Singular gérer SKAdNetwork.
        config.waitForTrackingAuthorizationWithTimeoutInterval = 300
        config.skAdNetworkEnabled = true
        config.manualSkanConversionManagement = false
        return config
    }

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Pubs AdMob : le SDK ne touche PLUS à la session audio d'iOS. Sinon il la laissait
        // en « SoloAmbient » après une pub → avec le bouton silencieux, tout le son du jeu
        // restait coupé au retour. La session reste gérée par la WebView (le jeu).
        MobileAds.shared.audioVideoManager.isAudioSessionApplicationManaged = true
        // IMPORTANT : on ne bloque PAS le lancement avec l'init attribution.
        // Singular est démarré au tour de boucle suivant, une fois la fenêtre/WebView
        // en place.
        DispatchQueue.main.async { [weak self] in
            guard let self = self, let config = self.makeSingularConfig() else { return }
            config.launchOptions = launchOptions
            Singular.start(config)
        }
        return true
    }

    // Notifications PUSH (@capacitor/push-notifications) : transmet le jeton APNs au plugin.
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }
    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    // Scene lifecycle : une seule scène, gérée par SceneDelegate (+ Main.storyboard).
    func application(_ application: UIApplication, configurationForConnecting connectingSceneSession: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration", sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self   // la fenêtre est créée par SceneDelegate
        return config
    }

    // Deep links → Singular (clic) + Capacitor. Appelés par le SceneDelegate.
    func handleOpenURL(_ url: URL) {
        if let config = makeSingularConfig() {
            config.openUrl = url
            Singular.start(config)
        }
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
    }

    func handleUserActivity(_ userActivity: NSUserActivity) {
        if let config = makeSingularConfig() {
            config.userActivity = userActivity
            Singular.start(config)
        }
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
    }
}

// Délégué de scène : crée EXPLICITEMENT la fenêtre (rattachée à la scène) avec le
// contrôleur Capacitor de Main.storyboard, et l'affiche. La fenêtre est retenue
// par `window` — sinon elle serait libérée → écran noir.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    private var appDelegate: AppDelegate? { UIApplication.shared.delegate as? AppDelegate }

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: windowScene)
        window.rootViewController = UIStoryboard(name: "Main", bundle: nil).instantiateInitialViewController()
        self.window = window
        window.makeKeyAndVisible()
        // App lancée à froid via un lien : on transmet.
        if let url = connectionOptions.urlContexts.first?.url {
            appDelegate?.handleOpenURL(url)
        }
        if let activity = connectionOptions.userActivities.first {
            appDelegate?.handleUserActivity(activity)
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        guard let url = URLContexts.first?.url else { return }
        appDelegate?.handleOpenURL(url)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        appDelegate?.handleUserActivity(userActivity)
    }

    // Retour au premier plan (ex. tap sur une notif de rappel) : si iOS a tué le
    // processus web pendant que l'app dormait, la WebView reste VIDE (écran noir)
    // sans toujours prévenir Capacitor. On le détecte (plus de titre / plus d'URL)
    // et on recharge le jeu.
    func sceneWillEnterForeground(_ scene: UIScene) {
        reloadIfBlank()
        // 2e contrôle un peu plus tard : le processus peut être déclaré mort après coup.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in self?.reloadIfBlank() }
    }

    private func reloadIfBlank() {
        guard let vc = window?.rootViewController as? CAPBridgeViewController,
              let webView = vc.webView, !webView.isLoading else { return }
        let blank = webView.url == nil || (webView.title ?? "").isEmpty
        guard blank else { return }
        if webView.url != nil {
            webView.reload()
        } else if let serverURL = vc.bridge?.config.serverURL {
            webView.load(URLRequest(url: serverURL))
        }
    }
}

// ---------------------------------------------------------------------------
// Pont JS → Singular : le jeu (site chargé dans la WebView) envoie ses événements
// (création de compte, achats intégrés, tuto, campagne…) via
// window.Capacitor.Plugins.Singular. Voir js/singular.js.
// ---------------------------------------------------------------------------
@objc(SingularPlugin)
public class SingularPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SingularPlugin"
    public let jsName = "Singular"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "event", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "revenue", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setCustomUserId", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unsetCustomUserId", returnType: CAPPluginReturnPromise),
    ]

    // Singular n'accepte que des valeurs texte/nombre dans les attributs.
    private func cleanArgs(_ raw: JSObject?) -> [String: Any] {
        var out: [String: Any] = [:]
        for (k, v) in raw ?? [:] {
            if let s = v as? String { out[k] = s }
            else if let n = v as? NSNumber { out[k] = n }
            else if let b = v as? Bool { out[k] = b ? "true" : "false" }
        }
        return out
    }

    @objc func event(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), !name.isEmpty else { return call.reject("name manquant") }
        let args = cleanArgs(call.getObject("args"))
        if args.isEmpty { Singular.event(name) } else { Singular.event(name, withArgs: args) }
        call.resolve()
    }

    // Achat intégré validé par le serveur : événement de revenu standard Singular (__iap__).
    @objc func revenue(_ call: CAPPluginCall) {
        guard let currency = call.getString("currency"), !currency.isEmpty,
              let amount = call.getDouble("amount"), amount > 0 else { return call.reject("montant invalide") }
        let args = cleanArgs(call.getObject("args"))
        if args.isEmpty { Singular.revenue(currency, amount: amount) }
        else { Singular.revenue(currency, amount: amount, withAttributes: args) }
        call.resolve()
    }

    @objc func setCustomUserId(_ call: CAPPluginCall) {
        if let id = call.getString("id"), !id.isEmpty { Singular.setCustomUserId(id) }
        call.resolve()
    }

    @objc func unsetCustomUserId(_ call: CAPPluginCall) {
        Singular.unsetCustomUserId()
        call.resolve()
    }
}

// ---------------------------------------------------------------------------
// Notifications PROVISOIRES (iOS 12+, façon Duolingo) : autorisation accordée SANS
// fenêtre d'Apple. Les notifs arrivent discrètement dans le centre de notifications
// (pas de bannière ni de son) avec « Garder » / « Désactiver ». La vraie fenêtre
// d'autorisation reste possible ensuite (opt-in du jeu). Voir js/notifications.js.
// ---------------------------------------------------------------------------
@objc(NotifAuthPlugin)
public class NotifAuthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NotifAuthPlugin"
    public let jsName = "NotifAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestProvisional", returnType: CAPPluginReturnPromise),
    ]

    private func label(_ s: UNAuthorizationStatus) -> String {
        switch s {
        case .authorized: return "authorized"
        case .provisional: return "provisional"
        case .ephemeral: return "ephemeral"
        case .denied: return "denied"
        case .notDetermined: return "notDetermined"
        @unknown default: return "notDetermined"
        }
    }

    @objc func status(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().getNotificationSettings { s in
            call.resolve(["status": self.label(s.authorizationStatus)])
        }
    }

    // Ne fait quelque chose QUE si l'utilisateur n'a jamais été sollicité : aucune fenêtre.
    @objc func requestProvisional(_ call: CAPPluginCall) {
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { s in
            guard s.authorizationStatus == .notDetermined else {
                return call.resolve(["status": self.label(s.authorizationStatus)])
            }
            center.requestAuthorization(options: [.alert, .sound, .badge, .provisional]) { _, _ in
                center.getNotificationSettings { s2 in
                    if s2.authorizationStatus == .provisional || s2.authorizationStatus == .authorized {
                        DispatchQueue.main.async { UIApplication.shared.registerForRemoteNotifications() }
                    }
                    call.resolve(["status": self.label(s2.authorizationStatus)])
                }
            }
        }
    }
}

// Contrôleur principal (Main.storyboard) : enregistre les ponts maison (Singular,
// notifications provisoires), qui ne sont pas des plugins npm et ne sont donc pas
// inscrits automatiquement par Capacitor.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(SingularPlugin())
        bridge?.registerPluginInstance(NotifAuthPlugin())
    }
}
