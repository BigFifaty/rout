You are updating my existing React Native / Expo iOS app called “Route” (Domino’s-style delivery helper).

Goal for this task:
Add full iOS Live Activity + Dynamic Island support using ActivityKit, with a simple bridge I can call from React Native. For now we are ONLY doing:
	•	basic Live Activity setup
	•	showing an apartment label and optional gate code in the Dynamic Island / Lock Screen
	•	a “Call” button in the expanded view that calls a provided phone number
	•	a simple test UI inside the app so I can manually start/update/end the Live Activity while sitting at home.

Please follow these requirements exactly and scan the repo before making changes:
	1.	Create Live Activity extension (Swift / SwiftUI)
	•	Add an ActivityKit Live Activity target for iOS 16.1+.
	•	Name it something like RouteLiveActivityExtension.
	•	Define RouteActivityAttributes with:
	•	struct RouteActivityAttributes: ActivityAttributes { struct ContentState: Codable, Hashable { let apartmentLabel: String; let gateCode: String?; let phoneNumber: String? } let stopId: String }
	•	In the Live Activity and Dynamic Island UI:
	•	Collapsed view: show only apartmentLabel in a clean, large, single line (e.g. “APT 713” or “House #2208”).
	•	Expanded view: show:
	•	Apartment label (headline)
	•	Optional gate code beneath (only if non-empty: “Gate: 1480”)
	•	A “Call” button that calls the phone number if provided.
	•	The “Call” button should trigger a URL like tel:// using Link or via the main app using a deep link. Make it work with a normal 10-digit US number.
	2.	Create a React Native native module bridge
	•	Add a native module named LiveActivityManager for iOS.
	•	It should expose these methods to JS/TS:
	•	startLiveActivity(params: { stopId: string; apartmentLabel: string; gateCode?: string; phoneNumber?: string }): Promise<void>
	•	updateLiveActivity(params: { apartmentLabel?: string; gateCode?: string; phoneNumber?: string }): Promise<void>
	•	endLiveActivity(): Promise<void>
	•	Internally:
	•	startLiveActivity starts a new Activity<RouteActivityAttributes> and stores the current Activity reference (e.g. in a static variable).
	•	updateLiveActivity safely updates the existing activity’s ContentState if it exists.
	•	endLiveActivity ends/dismisses the current activity.
	•	Handle errors gracefully (e.g. if ActivityKit not available or no active activity) and resolve the Promise instead of crashing; log any errors.
	3.	JS/TS wrapper + platform safety
	•	Create src/utils/liveActivity.ts (or similar) that exports safe wrappers:
	•	startRouteLiveActivity(...)
	•	updateRouteLiveActivity(...)
	•	endRouteLiveActivity()
	•	Inside these functions:
	•	Guard with Platform.OS === 'ios' and NativeModules.LiveActivityManager before calling.
	•	On Android or missing module, just no-op and console.log that Live Activities are not available.
	•	Keep typings simple and make it easy to import anywhere in the app.
	4.	Simple in-app test UI (for manual testing)
	•	Add a small dev/test component or screen, e.g. LiveActivityTest.tsx.
	•	Put it somewhere easy to navigate to (for example a hidden section on the home screen, or a route in dev mode).
	•	UI requirements:
	•	Text inputs for:
	•	Apartment Label (default example: “APT 713”)
	•	Gate Code (optional, default example: “1480”)
	•	Phone Number (optional, default my number so I can test)
	•	Buttons:
	•	“Start Live Activity”
	•	“Update Live Activity”
	•	“End Live Activity”
	•	Wire these buttons to the JS wrapper functions so I can:
	•	Start the Live Activity with the current form values.
	•	Change apartment label / gate code / phone number and tap “Update” to see the Dynamic Island update in real time.
	•	End the Live Activity.
	•	Ensure this test UI does not break production; if we already have an environment flag or dev mode, use that. Otherwise, put a clearly labeled test section at the bottom of the main screen.
	5.	General constraints & cleanup
	•	Do not break Android builds. All ActivityKit code must be iOS-only.
	•	Keep the new native code and bridge clean and documented at a high level.
	•	Update any necessary iOS project settings (entitlements, capabilities) so Live Activities and Dynamic Island work correctly.
	•	Add minimal comments at the top of each new file explaining its purpose (1–2 lines only).

When you’re done, summarize exactly:
	•	Which files you created/modified
	•	How to access the test UI in the app
	•	How I can run this on an iPhone with Dynamic Island and see the apartment label and gate code + test the Call button.