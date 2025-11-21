// LiveActivityManager provides React Native bridge for Live Activities
import Foundation
import React
import ActivityKit

@objc(LiveActivityManager)
class LiveActivityManager: NSObject, RCTBridgeModule {
    @available(iOS 16.1, *)
    private static var currentActivity: Activity<RouteActivityAttributes>?
    
    override init() {
        super.init()
        print("[LIVE:INIT] ========================================")
        print("[LIVE:INIT] LiveActivityManager initialized")
        print("[LIVE:INIT] iOS version: \(UIDevice.current.systemVersion)")
        if #available(iOS 16.1, *) {
            let areEnabled = ActivityAuthorizationInfo().areActivitiesEnabled
            print("[LIVE:INIT] Live Activities enabled: \(areEnabled)")
        } else {
            print("[LIVE:INIT] Live Activities not available (requires iOS 16.1+)")
        }
        print("[LIVE:INIT] ========================================")
    }
    
    @objc
    static func moduleName() -> String! {
        return "LiveActivityManager"
    }
    
    @objc
    static func requiresMainQueueSetup() -> Bool {
        return true
    }
    
    @objc
    func startLiveActivity(
        _ params: NSDictionary,
        resolver: @escaping RCTPromiseResolveBlock,
        rejecter: @escaping RCTPromiseRejectBlock
    ) {
        print("[LIVE:START] ========================================")
        print("[LIVE:START] startLiveActivity called")
        print("[LIVE:START] Parameters received:")
        print("[LIVE:START]   - stopId: \(params["stopId"] ?? "nil")")
        print("[LIVE:START]   - apartmentLabel: \(params["apartmentLabel"] ?? "nil")")
        print("[LIVE:START]   - gateCode: \(params["gateCode"] ?? "nil")")
        print("[LIVE:START]   - phoneNumber: \(params["phoneNumber"] ?? "nil")")
        
        guard #available(iOS 16.1, *) else {
            print("[LIVE:ERROR] iOS version check failed - requires iOS 16.1+")
            resolver(nil)
            return
        }
        
        print("[LIVE:START] iOS version check passed (16.1+)")
        
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            print("[LIVE:ERROR] Live Activities are not enabled in system settings")
            resolver(nil)
            return
        }
        
        print("[LIVE:START] Live Activities are enabled in system settings")
        
        do {
            guard let stopId = params["stopId"] as? String,
                  let apartmentLabel = params["apartmentLabel"] as? String else {
                print("[LIVE:ERROR] Missing required parameters")
                print("[LIVE:ERROR]   - stopId present: \(params["stopId"] != nil)")
                print("[LIVE:ERROR]   - apartmentLabel present: \(params["apartmentLabel"] != nil)")
                resolver(nil)
                return
            }
            
            let gateCode = params["gateCode"] as? String
            let phoneNumber = params["phoneNumber"] as? String
            
            print("[LIVE:START] Parameters validated:")
            print("[LIVE:START]   - stopId: '\(stopId)'")
            print("[LIVE:START]   - apartmentLabel: '\(apartmentLabel)'")
            print("[LIVE:START]   - gateCode: \(gateCode != nil ? "'\(gateCode!)'" : "nil")")
            print("[LIVE:START]   - phoneNumber: \(phoneNumber != nil ? "'\(phoneNumber!)'" : "nil")")
            
            // End any existing activity
            if let existingActivity = LiveActivityManager.currentActivity {
                print("[LIVE:START] Ending existing Live Activity before starting new one")
                Task {
                    await existingActivity.end(using: nil, dismissalPolicy: .immediate)
                    print("[LIVE:START] Existing activity ended")
                }
            } else {
                print("[LIVE:START] No existing activity to end")
            }
            
            print("[LIVE:START] Creating RouteActivityAttributes with stopId: '\(stopId)'")
            let attributes = RouteActivityAttributes(stopId: stopId)
            
            print("[LIVE:START] Creating ContentState:")
            print("[LIVE:START]   - apartmentLabel: '\(apartmentLabel)'")
            print("[LIVE:START]   - gateCode: \(gateCode != nil ? "'\(gateCode!)'" : "nil")")
            print("[LIVE:START]   - phoneNumber: \(phoneNumber != nil ? "'\(phoneNumber!)'" : "nil")")
            let contentState = RouteActivityAttributes.ContentState(
                apartmentLabel: apartmentLabel,
                gateCode: gateCode,
                phoneNumber: phoneNumber
            )
            
            print("[LIVE:START] Requesting Live Activity from ActivityKit...")
            let activity = try Activity<RouteActivityAttributes>.request(
                attributes: attributes,
                contentState: contentState,
                pushType: nil
            )
            
            LiveActivityManager.currentActivity = activity
            print("[LIVE:START] ✅ SUCCESS - Live Activity started for stopId: '\(stopId)'")
            print("[LIVE:START] ✅ Activity ID: \(activity.id)")
            print("[LIVE:START] ========================================")
            resolver(nil)
        } catch {
            print("[LIVE:ERROR] ❌ FAILED to start Live Activity")
            print("[LIVE:ERROR] Error type: \(type(of: error))")
            print("[LIVE:ERROR] Error description: \(error.localizedDescription)")
            if let nsError = error as NSError? {
                print("[LIVE:ERROR] Error domain: \(nsError.domain)")
                print("[LIVE:ERROR] Error code: \(nsError.code)")
                print("[LIVE:ERROR] Error userInfo: \(nsError.userInfo)")
            }
            print("[LIVE:ERROR] ========================================")
            resolver(nil)
        }
    }
    
    @objc
    func updateLiveActivity(
        _ params: NSDictionary,
        resolver: @escaping RCTPromiseResolveBlock,
        rejecter: @escaping RCTPromiseRejectBlock
    ) {
        print("[LIVE:UPDATE] ========================================")
        print("[LIVE:UPDATE] updateLiveActivity called")
        print("[LIVE:UPDATE] Parameters received:")
        print("[LIVE:UPDATE]   - apartmentLabel: \(params["apartmentLabel"] ?? "nil")")
        print("[LIVE:UPDATE]   - gateCode: \(params["gateCode"] ?? "nil")")
        print("[LIVE:UPDATE]   - phoneNumber: \(params["phoneNumber"] ?? "nil")")
        
        guard #available(iOS 16.1, *) else {
            print("[LIVE:ERROR] iOS version check failed - requires iOS 16.1+")
            resolver(nil)
            return
        }
        
        print("[LIVE:UPDATE] iOS version check passed (16.1+)")
        
        guard let activity = LiveActivityManager.currentActivity else {
            print("[LIVE:ERROR] No active Live Activity to update")
            print("[LIVE:ERROR] currentActivity is nil")
            resolver(nil)
            return
        }
        
        print("[LIVE:UPDATE] Found active Live Activity")
        print("[LIVE:UPDATE] Current activity ID: \(activity.id)")
        print("[LIVE:UPDATE] Current state:")
        print("[LIVE:UPDATE]   - apartmentLabel: '\(activity.contentState.apartmentLabel)'")
        print("[LIVE:UPDATE]   - gateCode: \(activity.contentState.gateCode != nil ? "'\(activity.contentState.gateCode!)'" : "nil")")
        print("[LIVE:UPDATE]   - phoneNumber: \(activity.contentState.phoneNumber != nil ? "'\(activity.contentState.phoneNumber!)'" : "nil")")
        
        Task {
            do {
                var updatedState = activity.contentState
                var hasChanges = false
                
                if let apartmentLabel = params["apartmentLabel"] as? String {
                    if updatedState.apartmentLabel != apartmentLabel {
                        print("[LIVE:UPDATE] Updating apartmentLabel: '\(updatedState.apartmentLabel)' -> '\(apartmentLabel)'")
                        updatedState.apartmentLabel = apartmentLabel
                        hasChanges = true
                    } else {
                        print("[LIVE:UPDATE] apartmentLabel unchanged: '\(apartmentLabel)'")
                    }
                }
                
                if let gateCode = params["gateCode"] as? String {
                    let newGateCode = gateCode.isEmpty ? nil : gateCode
                    if updatedState.gateCode != newGateCode {
                        print("[LIVE:UPDATE] Updating gateCode: \(updatedState.gateCode != nil ? "'\(updatedState.gateCode!)'" : "nil") -> \(newGateCode != nil ? "'\(newGateCode!)'" : "nil")")
                        updatedState.gateCode = newGateCode
                        hasChanges = true
                    } else {
                        print("[LIVE:UPDATE] gateCode unchanged: \(newGateCode != nil ? "'\(newGateCode!)'" : "nil")")
                    }
                } else if params["gateCode"] == nil {
                    // If gateCode is explicitly set to null/undefined, clear it
                    if updatedState.gateCode != nil {
                        print("[LIVE:UPDATE] Clearing gateCode (was: '\(updatedState.gateCode!)')")
                        updatedState.gateCode = nil
                        hasChanges = true
                    }
                }
                
                if let phoneNumber = params["phoneNumber"] as? String {
                    let newPhoneNumber = phoneNumber.isEmpty ? nil : phoneNumber
                    if updatedState.phoneNumber != newPhoneNumber {
                        print("[LIVE:UPDATE] Updating phoneNumber: \(updatedState.phoneNumber != nil ? "'\(updatedState.phoneNumber!)'" : "nil") -> \(newPhoneNumber != nil ? "'\(newPhoneNumber!)'" : "nil")")
                        updatedState.phoneNumber = newPhoneNumber
                        hasChanges = true
                    } else {
                        print("[LIVE:UPDATE] phoneNumber unchanged: \(newPhoneNumber != nil ? "'\(newPhoneNumber!)'" : "nil")")
                    }
                } else if params["phoneNumber"] == nil {
                    // If phoneNumber is explicitly set to null/undefined, clear it
                    if updatedState.phoneNumber != nil {
                        print("[LIVE:UPDATE] Clearing phoneNumber (was: '\(updatedState.phoneNumber!)')")
                        updatedState.phoneNumber = nil
                        hasChanges = true
                    }
                }
                
                if !hasChanges {
                    print("[LIVE:UPDATE] No changes detected - skipping update")
                    print("[LIVE:UPDATE] ========================================")
                    resolver(nil)
                    return
                }
                
                print("[LIVE:UPDATE] New state to apply:")
                print("[LIVE:UPDATE]   - apartmentLabel: '\(updatedState.apartmentLabel)'")
                print("[LIVE:UPDATE]   - gateCode: \(updatedState.gateCode != nil ? "'\(updatedState.gateCode!)'" : "nil")")
                print("[LIVE:UPDATE]   - phoneNumber: \(updatedState.phoneNumber != nil ? "'\(updatedState.phoneNumber!)'" : "nil")")
                print("[LIVE:UPDATE] Calling activity.update()...")
                
                await activity.update(using: updatedState)
                
                print("[LIVE:UPDATE] ✅ SUCCESS - Live Activity updated")
                print("[LIVE:UPDATE] Activity ID: \(activity.id)")
                print("[LIVE:UPDATE] ========================================")
                resolver(nil)
            } catch {
                print("[LIVE:ERROR] ❌ FAILED to update Live Activity")
                print("[LIVE:ERROR] Error type: \(type(of: error))")
                print("[LIVE:ERROR] Error description: \(error.localizedDescription)")
                if let nsError = error as NSError? {
                    print("[LIVE:ERROR] Error domain: \(nsError.domain)")
                    print("[LIVE:ERROR] Error code: \(nsError.code)")
                    print("[LIVE:ERROR] Error userInfo: \(nsError.userInfo)")
                }
                print("[LIVE:ERROR] ========================================")
                resolver(nil)
            }
        }
    }
    
    @objc
    func endLiveActivity(
        _ resolve: @escaping RCTPromiseResolveBlock,
        rejecter: @escaping RCTPromiseRejectBlock
    ) {
        print("[LIVE:END] ========================================")
        print("[LIVE:END] endLiveActivity called")
        
        guard #available(iOS 16.1, *) else {
            print("[LIVE:ERROR] iOS version check failed - requires iOS 16.1+")
            resolve(nil)
            return
        }
        
        print("[LIVE:END] iOS version check passed (16.1+)")
        
        guard let activity = LiveActivityManager.currentActivity else {
            print("[LIVE:ERROR] No active Live Activity to end")
            print("[LIVE:ERROR] currentActivity is nil")
            resolve(nil)
            return
        }
        
        print("[LIVE:END] Found active Live Activity to end")
        print("[LIVE:END] Activity ID: \(activity.id)")
        print("[LIVE:END] Current state:")
        print("[LIVE:END]   - stopId: '\(activity.attributes.stopId)'")
        print("[LIVE:END]   - apartmentLabel: '\(activity.contentState.apartmentLabel)'")
        print("[LIVE:END]   - gateCode: \(activity.contentState.gateCode != nil ? "'\(activity.contentState.gateCode!)'" : "nil")")
        print("[LIVE:END]   - phoneNumber: \(activity.contentState.phoneNumber != nil ? "'\(activity.contentState.phoneNumber!)'" : "nil")")
        print("[LIVE:END] Calling activity.end() with immediate dismissal...")
        
        Task {
            await activity.end(using: nil, dismissalPolicy: .immediate)
            LiveActivityManager.currentActivity = nil
            print("[LIVE:END] ✅ SUCCESS - Live Activity ended and dismissed")
            print("[LIVE:END] currentActivity set to nil")
            print("[LIVE:END] ========================================")
            resolve(nil)
        }
    }
}

