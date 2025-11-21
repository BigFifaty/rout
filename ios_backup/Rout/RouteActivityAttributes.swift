// RouteActivityAttributes defines the data structure for Live Activities
import ActivityKit

public struct RouteActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var apartmentLabel: String
        public var gateCode: String?
        public var phoneNumber: String?
        
        public init(apartmentLabel: String, gateCode: String?, phoneNumber: String?) {
            self.apartmentLabel = apartmentLabel
            self.gateCode = gateCode
            self.phoneNumber = phoneNumber
        }
    }
    
    public var stopId: String
    
    public init(stopId: String) {
        self.stopId = stopId
    }
}

