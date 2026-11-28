
// ---- Baseline POC native probes (appended to the generated AppDelegate.swift by native/patch-ios.sh) ----
// Results go to UserDefaults under the "CapacitorStorage." prefix so the web layer reads them with @capacitor/preferences.

enum BaselinePOCNative {
    static let refreshId = "app.baseline.poc.refresh"

    /// Must run before application(_:didFinishLaunchingWithOptions:) returns (BGTaskScheduler requirement).
    static func register() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: refreshId, using: nil) { task in
            guard let t = task as? BGAppRefreshTask else { task.setTaskCompleted(success: false); return }
            handle(t)
        }
        NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { _ in schedule() }
        // v2: report how the database files are stored (encryption header, Data Protection class) each time the app
        // becomes active, so the web layer can show it without a custom plugin.
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in fileProbe() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { fileProbe() }
        schedule()
        if Bundle.main.object(forInfoDictionaryKey: "BaselineHealthKitTest") as? Bool == true {
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { healthKitProbe() }
        } else {
            set("healthkit", "Not tested in this build (install the HealthKit variant to test).")
        }
    }

    static func schedule() {
        let request = BGAppRefreshTaskRequest(identifier: refreshId)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        do { try BGTaskScheduler.shared.submit(request); set("bgScheduleError", "") }
        catch { set("bgScheduleError", "\(error)") }
    }

    static func handle(_ task: BGAppRefreshTask) {
        schedule()
        task.expirationHandler = { task.setTaskCompleted(success: false) }
        let n = (Int(UserDefaults.standard.string(forKey: "CapacitorStorage.bgRunsCount") ?? "0") ?? 0) + 1
        set("bgRunsCount", String(n))
        set("bgLastRun", ISO8601DateFormatter().string(from: Date()))
        task.setTaskCompleted(success: true)
    }

    static func healthKitProbe() {
        guard HKHealthStore.isHealthDataAvailable() else { set("healthkit", "error: HealthKit is not available on this device"); return }
        let store = HKHealthStore()
        guard let steps = HKObjectType.quantityType(forIdentifier: .stepCount) else { return }
        store.requestAuthorization(toShare: [], read: [steps]) { ok, err in
            set("healthkit", ok ? "authorization request completed: the HealthKit entitlement was accepted" : "error: \(err?.localizedDescription ?? "unknown")")
        }
    }

    /// Lists the SQLite files: first 16 bytes ("SQLite format 3" = plain), file protection class and size. No contents.
    static func fileProbe() {
        let fm = FileManager.default
        guard let lib = fm.urls(for: .libraryDirectory, in: .userDomainMask).first else { return }
        let dir = lib.appendingPathComponent("CapacitorDatabase")
        let names = (try? fm.contentsOfDirectory(atPath: dir.path)) ?? []
        var out: [[String: Any]] = []
        for name in names.sorted() {
            let url = dir.appendingPathComponent(name)
            let attrs = (try? fm.attributesOfItem(atPath: url.path)) ?? [:]
            var header = "unreadable"
            if let h = try? FileHandle(forReadingFrom: url) {
                let d = h.readData(ofLength: 16)
                try? h.close()
                header = d.starts(with: Array("SQLite format 3".utf8)) ? "plain SQLite" : (d.isEmpty ? "empty" : "not plain SQLite")
            }
            let prot = (attrs[.protectionKey] as? FileProtectionType)?.rawValue ?? "none reported"
            out.append(["name": name, "header": header, "protection": prot, "bytes": (attrs[.size] as? NSNumber)?.intValue ?? 0])
        }
        if let data = try? JSONSerialization.data(withJSONObject: out), let json = String(data: data, encoding: .utf8) { set("fileProbe", json) }
    }

    static func set(_ key: String, _ value: String) {
        UserDefaults.standard.set(value, forKey: "CapacitorStorage." + key)
    }
}
