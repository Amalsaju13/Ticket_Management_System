import React from "react";
import { AppBar, Box, Container, Toolbar, Typography } from "@mui/material";
import ConfirmationNumberOutlinedIcon from "@mui/icons-material/ConfirmationNumberOutlined";
import { Link as RouterLink } from "react-router-dom";
import { AccountSwitcher } from "../features/auth/AccountSwitcher";

interface AppLayoutProps {
  children: React.ReactNode;
  onAccountChanged?: () => void;
}

export const AppLayout: React.FC<AppLayoutProps> = ({ children, onAccountChanged }) => {
  return (
    <Box sx={{ minHeight: "100vh", display: "flex", flexDirection: "column", bgcolor: "background.default" }}>
      <AppBar
        position="sticky"
        color="inherit"
        elevation={0}
        sx={{ borderBottom: "1px solid", borderColor: "divider", bgcolor: "background.paper" }}
      >
        <Container maxWidth="lg">
          <Toolbar disableGutters sx={{ justifyContent: "space-between", minHeight: 64 }}>
            <Box
              component={RouterLink}
              to="/"
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1.25,
                textDecoration: "none",
                color: "text.primary",
              }}
            >
              <Box
                sx={{
                  width: 34,
                  height: 34,
                  borderRadius: 1.5,
                  bgcolor: "primary.main",
                  color: "white",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <ConfirmationNumberOutlinedIcon fontSize="small" />
              </Box>
              <Box>
                <Typography variant="subtitle1" fontWeight={700} lineHeight={1.1}>
                  Tickets
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: { xs: "none", sm: "block" } }}>
                  Facility & Department Operations
                </Typography>
              </Box>
            </Box>

            <AccountSwitcher onAccountChanged={onAccountChanged} />
          </Toolbar>
        </Container>
      </AppBar>

      <Box component="main" sx={{ flex: 1, py: { xs: 2, sm: 3 } }}>
        <Container maxWidth="lg">{children}</Container>
      </Box>
    </Box>
  );
};
