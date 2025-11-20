// LiveActivityManager provides React Native bridge for Live Activities
import Foundation
import React
import ActivityKit

@available(iOS 16.1, *)
@objc(LiveActivityManager)
class LiveActivityManager: NSObject {
    private static var currentActivity: Activity<RouteActivityAttributes>?
    
    @objc
    static func requiresMainQueueSetup() -> Bool {
        return false
    }
    
    @objc
    func startLiveActivity(
        _ params: NSDictionary,
        resolver: @escaping RCTPromiseResolveBlock,
        rejecter: @escaping RCTPromiseRejectBlock
    ) {
        guard #available(iOS 16.1, *) else {
            resolver(nil)
            return
        }
        
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            print("[LiveActivityManager] Live Activities are not enabled")
            resolver(nil)
            return
        }
        
        do {
            guard let stopId = params["stopId"] as? String,
                  let apartmentLabel = params["apartmentLabel"] as? String else {
                print("[LiveActivityManager] Missing required parameters: stopId or apartmentLabel")
                resolver(nil)
                return
            }
            
            let gateCode = params["gateCode"] as? String
            let phoneNumber = params["phoneNumber"] as? String
            
            // End any existing activity
            if let existingActivity = LiveActivityManager.currentActivity {
                Task {
                    await existingActivity.end(using: nil, dismissalPolicy: .immediate)
                }
            }
            
            let attributes = RouteActivityAttributes(stopId: stopId)
            let contentState = RouteActivityAttributes.ContentState(
                apartmentLabel: apartmentLabel,
                gateCode: gateCode,
                phoneNumber: phoneNumber
            )
            
            let activity = try Activity<RouteActivityAttributes>.request(
                attributes: attributes,
                contentState: contentState,
                pushType: nil
            )
            
            LiveActivityManager.currentActivity = activity
            print("[LiveActivityManager] Started Live Activity with stopId: \(stopId)")
            resolver(nil)
        } catch {
            print("[LiveActivityManager] Error starting Live Activity: \(error.localizedDescription)")
            resolver(nil)
        }
    }
    
    @objc
    func updateLiveActivity(
        _ params: NSDictionary,
        resolver: @escaping RCTPromiseResolveBlock,
        rejecter: @escaping RCTPromiseRejectBlock
    ) {
        guard #available(iOS 16.1, *) else {
            resolver(nil)
            return
        }
        
        guard let activity = LiveActivityManager.currentActivity else {
            print("[LiveActivityManager] No active Live Activity to update")
            resolver(nil)
            return
        }
        
        Task {
            do {
                var updatedState = activity.contentState
                
                if let apartmentLabel = params["apartmentLabel"] as? String {
                    updatedState.apartmentLabel = apartmentLabel
                }
                
                if let gateCode = params["gateCode"] as? String {
                    updatedState.gateCode = gateCode.isEmpty ? nil : gateCode
                } else if params["gateCode"] == nil {
                    // If gateCode is explicitly set to null/undefined, clear it
                    updatedState.gateCode = nil
                }
                
                if let phoneNumber = params["phoneNumber"] as? String {
                    updatedState.phoneNumber = phoneNumber.isEmpty ? nil : phoneNumber
                } else if params["phoneNumber"] == nil {
                    // If phoneNumber is explicitly set to null/undefined, clear it
                    updatedState.phoneNumber = nil
                }
                
                await activity.update(using: updatedState)
                print("[LiveActivityManager] Updated Live Activity")
                resolver(nil)
            } catch {
                print("[LiveActivityManager] Error updating Live Activity: \(error.localizedDescription)")
                resolver(nil)
            }
        }
    }
    
    @objc
    func endLiveActivity(
        _ resolve: @escaping RCTPromiseResolveBlock,
        rejecter: @escaping RCTPromiseRejectBlock
    ) {
        guard #available(iOS 16.1, *) else {
            resolve(nil)
            return
        }
        
        guard let activity = LiveActivityManager.currentActivity else {
            print("[LiveActivityManager] No active Live Activity to end")
            resolve(nil)
            return
        }
        
        Task {
            await activity.end(using: nil, dismissalPolicy: .immediate)
            LiveActivityManager.currentActivity = nil
            print("[LiveActivityManager] Ended Live Activity")
            resolve(nil)
        }
    }
}

