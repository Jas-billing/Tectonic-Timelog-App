import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./lib/auth";
import { SettingsProvider } from "./lib/settings";
import { ToastProvider } from "./lib/toast";
import { registerNotificationSw } from "./lib/sw";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AdminLayout } from "./components/AdminLayout";
import { LoginPage } from "./routes/Login";
import { InactivePage } from "./routes/Inactive";
import { PendingPage } from "./routes/Pending";
import { DeveloperDashboard } from "./routes/DeveloperDashboard";
import { AdminDashboard } from "./routes/AdminDashboard";
import { AdminClients } from "./routes/AdminClients";
import { AdminTasks } from "./routes/AdminTasks";
import { AdminUsers } from "./routes/AdminUsers";
import { AdminExport } from "./routes/AdminExport";
import { AdminAuditLogs } from "./routes/AdminAuditLogs";
import { AdminSettings } from "./routes/AdminSettings";
import { ClientDashboard } from "./routes/ClientDashboard";
import "./App.css";

export default function App() {
  // Register the notification service worker as soon as permission is granted,
  // independent of which page the user is on. The dev dashboard still asks for
  // permission on its own — this just makes sure the SW is ready everywhere.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      void registerNotificationSw();
    }
  }, []);

  return (
    <ToastProvider>
      <AuthProvider>
        <SettingsProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/inactive" element={<InactivePage />} />
            <Route path="/pending" element={<PendingPage />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute allow={["developer"]}>
                  <DeveloperDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <ProtectedRoute allow={["admin"]}>
                  <AdminLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<AdminDashboard />} />
              <Route path="clients" element={<AdminClients />} />
              <Route path="tasks" element={<AdminTasks />} />
              <Route path="users" element={<AdminUsers />} />
              <Route path="export" element={<AdminExport />} />
              <Route path="audit-logs" element={<AdminAuditLogs />} />
              <Route path="settings" element={<AdminSettings />} />
            </Route>
            <Route
              path="/client"
              element={
                <ProtectedRoute allow={["client"]}>
                  <ClientDashboard />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </BrowserRouter>
        </SettingsProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
