// RouteActivityAttributes defines the data structure for Live Activities
import ActivityKit

struct RouteActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var apartmentLabel: String
        var gateCode: String?
        var phoneNumber: String?
    }
    
    var stopId: String
}

