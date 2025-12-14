import React, { useState } from "react";
import { View, Text, ScrollView, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { Pressable } from "react-native";
import { Dialog } from "heroui-native";
import { useToast } from "heroui-native";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "heroui-native";
import { FormField, FormFieldLabel, FormFieldDescription, FormFieldErrorMessage } from "heroui-native";
import { TextField } from "heroui-native";
import { Button } from "heroui-native";

export default function UIPlaygroundScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [formValue, setFormValue] = useState("");
  const [activeTab, setActiveTab] = useState("tab1");

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          style={styles.backButton}
        >
          <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.headerTitle}>UI Playground</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Dialog Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Dialog</Text>
          <Pressable
            onPress={() => setDialogOpen(true)}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Open Dialog</Text>
          </Pressable>

          <Dialog.Root open={dialogOpen} onOpenChange={setDialogOpen}>
            <Dialog.Content>
              <Dialog.Title>Dialog Example</Dialog.Title>
              <Dialog.Description>
                This is a sample dialog component from HeroUI Native. You can use it to display important information or confirmations.
              </Dialog.Description>
              <View style={styles.dialogActions}>
                <Button variant="outline" onPress={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button onPress={() => setDialogOpen(false)}>
                  Confirm
                </Button>
              </View>
              <Dialog.Close />
            </Dialog.Content>
          </Dialog.Root>
        </View>

        {/* Toast Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Toast</Text>
          <View style={styles.buttonRow}>
            <Pressable
              onPress={() => {
                toast({
                  title: "Success Toast",
                  description: "This is a success message",
                  variant: "success",
                });
              }}
              style={[styles.button, styles.buttonSmall]}
            >
              <Text style={styles.buttonText}>Success</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                toast({
                  title: "Error Toast",
                  description: "This is an error message",
                  variant: "error",
                });
              }}
              style={[styles.button, styles.buttonSmall]}
            >
              <Text style={styles.buttonText}>Error</Text>
            </Pressable>
          </View>
          <View style={styles.buttonRow}>
            <Pressable
              onPress={() => {
                toast({
                  title: "Info Toast",
                  description: "This is an info message",
                  variant: "info",
                });
              }}
              style={[styles.button, styles.buttonSmall]}
            >
              <Text style={styles.buttonText}>Info</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                toast({
                  title: "Warning Toast",
                  description: "This is a warning message",
                  variant: "warning",
                });
              }}
              style={[styles.button, styles.buttonSmall]}
            >
              <Text style={styles.buttonText}>Warning</Text>
            </Pressable>
          </View>
        </View>

        {/* Tabs Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Tabs</Text>
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList>
              <TabsTrigger value="tab1">Tab 1</TabsTrigger>
              <TabsTrigger value="tab2">Tab 2</TabsTrigger>
              <TabsTrigger value="tab3">Tab 3</TabsTrigger>
            </TabsList>
            <TabsContent value="tab1">
              <View style={styles.tabContent}>
                <Text style={styles.tabText}>Content for Tab 1</Text>
                <Text style={styles.tabDescription}>
                  This is the content displayed when Tab 1 is selected.
                </Text>
              </View>
            </TabsContent>
            <TabsContent value="tab2">
              <View style={styles.tabContent}>
                <Text style={styles.tabText}>Content for Tab 2</Text>
                <Text style={styles.tabDescription}>
                  This is the content displayed when Tab 2 is selected.
                </Text>
              </View>
            </TabsContent>
            <TabsContent value="tab3">
              <View style={styles.tabContent}>
                <Text style={styles.tabText}>Content for Tab 3</Text>
                <Text style={styles.tabDescription}>
                  This is the content displayed when Tab 3 is selected.
                </Text>
              </View>
            </TabsContent>
          </Tabs>
        </View>

        {/* FormField Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Form Field</Text>
          <FormField>
            <FormFieldLabel>Sample Input</FormFieldLabel>
            <TextField>
              <TextField.Label>Input Label</TextField.Label>
              <TextField.Input
                placeholder="Enter some text..."
                value={formValue}
                onChangeText={setFormValue}
              />
              <TextField.Description>
                {formValue.length > 0 ? `${formValue.length} characters` : "Enter text to see character count"}
              </TextField.Description>
            </TextField>
          </FormField>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0F1112",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.1)",
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  section: {
    marginBottom: 32,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: "600",
    color: "#FFFFFF",
    marginBottom: 16,
  },
  button: {
    backgroundColor: "#6B9BD4",
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonSmall: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
  },
  buttonRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 12,
  },
  tabContent: {
    padding: 16,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderRadius: 8,
    marginTop: 8,
  },
  tabText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#FFFFFF",
    marginBottom: 8,
  },
  tabDescription: {
    fontSize: 14,
    color: "#9CA3AF",
  },
  dialogActions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 16,
    justifyContent: "flex-end",
  },
});
