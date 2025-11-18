import React, { Component, ReactNode } from "react";
import { View, Text, Pressable, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getLogs } from "./consoleBridge";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: React.ErrorInfo | null;
  showDebug: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      showDebug: false,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    // Log error to console for consoleBridge to capture
    console.error("ErrorBoundary caught an error:", error, errorInfo);

    this.setState({
      error,
      errorInfo,
    });
  }

  handleReset = () => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
      showDebug: false,
    });
  };

  toggleDebug = () => {
    this.setState({ showDebug: !this.state.showDebug });
  };

  render() {
    if (this.state.hasError) {
      const { error, errorInfo, showDebug } = this.state;
      const logs = getLogs();

      return (
        <View style={{ flex: 1, backgroundColor: "#0F1112" }}>
          <View style={{ flex: 1, padding: 24, justifyContent: "center" }}>
            {/* Error Icon */}
            <View style={{ alignItems: "center", marginBottom: 24 }}>
              <View
                style={{
                  width: 80,
                  height: 80,
                  borderRadius: 40,
                  backgroundColor: "#DC2626",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 16,
                }}
              >
                <Ionicons name="alert-circle" size={48} color="#FFF" />
              </View>
              <Text
                style={{
                  color: "#FFF",
                  fontSize: 24,
                  fontWeight: "bold",
                  textAlign: "center",
                  marginBottom: 8,
                }}
              >
                Something Went Wrong
              </Text>
              <Text
                style={{
                  color: "#9CA3AF",
                  fontSize: 14,
                  textAlign: "center",
                  lineHeight: 20,
                }}
              >
                The app encountered an unexpected error. Try restarting or view debug info below.
              </Text>
            </View>

            {/* Action Buttons */}
            <View style={{ marginBottom: 24 }}>
              <Pressable
                onPress={this.handleReset}
                style={({ pressed }) => ({
                  backgroundColor: "#6B9BD4",
                  borderRadius: 12,
                  padding: 16,
                  marginBottom: 12,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <Text
                  style={{
                    color: "#0F1112",
                    fontSize: 16,
                    fontWeight: "bold",
                    textAlign: "center",
                  }}
                >
                  Restart App
                </Text>
              </Pressable>

              <Pressable
                onPress={this.toggleDebug}
                style={({ pressed }) => ({
                  backgroundColor: "rgba(255, 255, 255, 0.05)",
                  borderWidth: 1,
                  borderColor: "rgba(107, 155, 212, 0.2)",
                  borderRadius: 12,
                  padding: 16,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <Text
                  style={{
                    color: "#6B9BD4",
                    fontSize: 16,
                    fontWeight: "bold",
                    textAlign: "center",
                  }}
                >
                  {showDebug ? "Hide Debug Info" : "Show Debug Info"}
                </Text>
              </Pressable>
            </View>

            {/* Debug Info */}
            {showDebug && (
              <ScrollView
                style={{
                  backgroundColor: "rgba(255, 255, 255, 0.05)",
                  borderWidth: 1,
                  borderColor: "rgba(107, 155, 212, 0.2)",
                  borderRadius: 12,
                  padding: 16,
                  maxHeight: 300,
                }}
              >
                <Text
                  style={{
                    color: "#6B9BD4",
                    fontSize: 12,
                    fontWeight: "bold",
                    marginBottom: 8,
                  }}
                >
                  ERROR DETAILS
                </Text>
                <Text style={{ color: "#DC2626", fontSize: 12, marginBottom: 12 }}>
                  {error?.toString()}
                </Text>

                {errorInfo && (
                  <>
                    <Text
                      style={{
                        color: "#6B9BD4",
                        fontSize: 12,
                        fontWeight: "bold",
                        marginBottom: 8,
                      }}
                    >
                      STACK TRACE
                    </Text>
                    <Text style={{ color: "#9CA3AF", fontSize: 10, marginBottom: 12 }}>
                      {errorInfo.componentStack}
                    </Text>
                  </>
                )}

                <Text
                  style={{
                    color: "#6B9BD4",
                    fontSize: 12,
                    fontWeight: "bold",
                    marginBottom: 8,
                  }}
                >
                  RECENT LOGS
                </Text>
                <Text style={{ color: "#9CA3AF", fontSize: 10 }}>
                  {logs.slice(-20).join("\n")}
                </Text>
              </ScrollView>
            )}
          </View>
        </View>
      );
    }

    return this.props.children;
  }
}
