import React, { useState } from "react";
import { Box, CircularProgress, CssBaseline, ThemeProvider, Typography } from "@mui/material";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "./components/AppLayout";
import { AuthProvider, useAuth } from "./features/auth/AuthContext";
import { TicketDetailPage } from "./features/tickets/TicketDetailPage";
import { TicketListPage } from "./features/tickets/TicketListPage";
import { appTheme } from "./theme";

const AppShell: React.FC = () => {
  const { isLoading } = useAuth();
  const [accountEpoch, setAccountEpoch] = useState(0);

  if (isLoading) {
    return (
      <Box
        sx={{
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 2,
          bgcolor: "background.default",
        }}
      >
        <CircularProgress />
        <Typography variant="body2" color="text.secondary">
          Loading UrbanVault Ticketing workspace...
        </Typography>
      </Box>
    );
  }

  return (
    <AppLayout onAccountChanged={() => setAccountEpoch((e) => e + 1)}>
      <Routes>
        <Route path="/" element={<TicketListPage accountEpoch={accountEpoch} />} />
        <Route path="/tickets/:id" element={<TicketDetailPage accountEpoch={accountEpoch} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppLayout>
  );
};

export const App: React.FC = () => {
  return (
    <ThemeProvider theme={appTheme}>
      <CssBaseline />
      <AuthProvider>
        <BrowserRouter>
          <AppShell />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
};

export default App;
