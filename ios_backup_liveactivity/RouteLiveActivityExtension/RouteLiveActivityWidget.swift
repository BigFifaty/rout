// RouteLiveActivityWidget provides the UI for Live Activity and Dynamic Island
import ActivityKit
import SwiftUI
import WidgetKit

// Import RouteActivityAttributes from main app target
// Note: In Xcode, ensure RouteActivityAttributes.swift is added to both targets

@available(iOS 16.1, *)
struct RouteLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RouteActivityAttributes.self) { context in
            // Lock screen/banner UI
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text(context.state.apartmentLabel)
                        .font(.headline)
                        .foregroundColor(.primary)
                    Spacer()
                }
                
                if let gateCode = context.state.gateCode, !gateCode.isEmpty {
                    Text("Gate: \(gateCode)")
                        .font(.subheadline)
                        .foregroundColor(.secondary)
                }
                
                if let phoneNumber = context.state.phoneNumber, !phoneNumber.isEmpty {
                    Link(destination: URL(string: "tel://\(phoneNumber)")!) {
                        HStack {
                            Image(systemName: "phone.fill")
                            Text("Call")
                        }
                        .font(.subheadline)
                        .foregroundColor(.blue)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(Color.blue.opacity(0.1))
                        .cornerRadius(8)
                    }
                }
            }
            .padding()
            .activityBackgroundTint(Color.black.opacity(0.1))
        } dynamicIsland: { context in
            DynamicIsland {
                // Expanded UI
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(context.state.apartmentLabel)
                            .font(.headline)
                            .foregroundColor(.primary)
                        
                        if let gateCode = context.state.gateCode, !gateCode.isEmpty {
                            Text("Gate: \(gateCode)")
                                .font(.subheadline)
                                .foregroundColor(.secondary)
                        }
                    }
                }
                
                DynamicIslandExpandedRegion(.trailing) {
                    if let phoneNumber = context.state.phoneNumber, !phoneNumber.isEmpty {
                        Link(destination: URL(string: "tel://\(phoneNumber)")!) {
                            HStack {
                                Image(systemName: "phone.fill")
                                Text("Call")
                            }
                            .font(.subheadline)
                            .foregroundColor(.blue)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 6)
                            .background(Color.blue.opacity(0.1))
                            .cornerRadius(8)
                        }
                    }
                }
                
                DynamicIslandExpandedRegion(.bottom) {
                    // Additional content if needed
                }
            } compactLeading: {
                // Compact leading - show apartment label
                Text(context.state.apartmentLabel)
                    .font(.system(size: 14, weight: .medium))
                    .foregroundColor(.primary)
                    .lineLimit(1)
            } compactTrailing: {
                // Compact trailing - can show icon or additional info
                Image(systemName: "mappin.circle.fill")
                    .foregroundColor(.secondary)
            } minimal: {
                // Minimal view - just icon
                Image(systemName: "mappin.circle.fill")
                    .foregroundColor(.secondary)
            }
        }
    }
}

