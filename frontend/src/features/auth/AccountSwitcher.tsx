import React, { useState } from "react";
import {
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  ListItemAvatar,
  ListItemText,
  Menu,
  MenuItem,
  TextField,
  Typography,
} from "@mui/material";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import LoginIcon from "@mui/icons-material/Login";
import LogoutIcon from "@mui/icons-material/Logout";
import SwapHorizIcon from "@mui/icons-material/SwapHoriz";
import { useAuth } from "./AuthContext";
import type { UserRole } from "../../api/types";

const ROLE_COLORS: Record<UserRole, "primary" | "secondary" | "warning" | "success"> = {
  CLIENT_POC: "primary",
  FACILITY_MANAGER: "secondary",
  DEPT_POC: "warning",
  WORKER: "success",
};

export const AccountSwitcher: React.FC<{ onAccountChanged?: () => void }> = ({
  onAccountChanged,
}) => {
  const { user, demoAccounts, isSwitching, authError, switchDemoAccount, login, logout } =
    useAuth();
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  const handleSwitch = async (targetUsername: string) => {
    setAnchorEl(null);
    if (user?.username === targetUsername) return;
    const ok = await switchDemoAccount(targetUsername);
    if (ok && onAccountChanged) {
      onAccountChanged();
    }
  };

  const handleManualLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return;
    const ok = await login(username.trim(), password);
    if (ok) {
      setLoginOpen(false);
      setUsername("");
      setPassword("");
      onAccountChanged?.();
    }
  };

  if (!user) {
    return (
      <>
        <Button
          variant="contained"
          size="small"
          startIcon={<LoginIcon />}
          onClick={() => setLoginOpen(true)}
        >
          Sign In
        </Button>
        <Dialog open={loginOpen} onClose={() => setLoginOpen(false)} maxWidth="xs" fullWidth>
          <form onSubmit={handleManualLogin}>
            <DialogTitle>Sign In</DialogTitle>
            <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, pt: 1 }}>
              {authError && (
                <Typography color="error" variant="body2">
                  {authError}
                </Typography>
              )}
              <TextField
                label="Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                autoFocus
                fullWidth
              />
              <TextField
                label="Password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                fullWidth
              />
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setLoginOpen(false)}>Cancel</Button>
              <Button type="submit" variant="contained" disabled={isSwitching}>
                {isSwitching ? "Signing in..." : "Sign In"}
              </Button>
            </DialogActions>
          </form>
        </Dialog>
      </>
    );
  }

  return (
    <>
      <Button
        variant="outlined"
        onClick={(e) => setAnchorEl(e.currentTarget)}
        disabled={isSwitching}
        aria-label="Switch demo account"
        endIcon={isSwitching ? <CircularProgress size={16} /> : <KeyboardArrowDownIcon />}
        sx={{
          bgcolor: "background.paper",
          borderColor: "divider",
          color: "text.primary",
          px: 1.5,
          py: 0.75,
        }}
      >
        <Avatar
          sx={{
            width: 28,
            height: 28,
            fontSize: 12,
            mr: 1,
            bgcolor: "primary.main",
          }}
        >
          {user.initials}
        </Avatar>
        <Box sx={{ textAlign: "left", mr: 0.5 }}>
          <Typography variant="body2" fontWeight={600} lineHeight={1.2}>
            {user.full_name}
          </Typography>
          <Typography variant="caption" color="text.secondary" lineHeight={1.1}>
            {user.display_title || user.role_label}
          </Typography>
        </Box>
      </Button>

      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={() => setAnchorEl(null)}
        PaperProps={{ sx: { width: 340, maxHeight: 480 } }}
      >
        <Box sx={{ px: 2, py: 1.25 }}>
          <Typography variant="caption" color="text.secondary" fontWeight={700}>
            SWITCH SEEDED ACCOUNT (JWT AUTH)
          </Typography>
        </Box>
        <Divider />
        {demoAccounts.map((acc) => {
          const isCurrent = acc.username === user.username;
          return (
            <MenuItem
              key={acc.id}
              selected={isCurrent}
              onClick={() => handleSwitch(acc.username)}
              sx={{ py: 1.1 }}
            >
              <ListItemAvatar sx={{ minWidth: 42 }}>
                <Avatar
                  sx={{
                    width: 30,
                    height: 30,
                    fontSize: 12,
                    bgcolor: isCurrent ? "primary.main" : "grey.300",
                    color: isCurrent ? "white" : "text.primary",
                  }}
                >
                  {acc.initials}
                </Avatar>
              </ListItemAvatar>
              <ListItemText
                primary={
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <Typography variant="body2" fontWeight={600}>
                      {acc.full_name}
                    </Typography>
                    <Chip
                      label={acc.role_label}
                      size="small"
                      color={ROLE_COLORS[acc.role]}
                      variant={isCurrent ? "filled" : "outlined"}
                      sx={{ height: 20, fontSize: 11 }}
                    />
                  </Box>
                }
                secondary={
                  acc.department_name
                    ? `${acc.formatted_label} • ${acc.department_name} Dept`
                    : acc.client_name
                      ? `${acc.formatted_label} • ${acc.client_name}`
                      : acc.formatted_label
                }
              />
            </MenuItem>
          );
        })}
        <Divider />
        <MenuItem
          onClick={() => {
            setAnchorEl(null);
            setLoginOpen(true);
          }}
        >
          <SwapHorizIcon fontSize="small" sx={{ mr: 1.5, color: "text.secondary" }} />
          <Typography variant="body2">Sign in with credentials...</Typography>
        </MenuItem>
        <MenuItem
          onClick={() => {
            setAnchorEl(null);
            logout();
          }}
        >
          <LogoutIcon fontSize="small" sx={{ mr: 1.5, color: "error.main" }} />
          <Typography variant="body2" color="error.main">
            Sign out
          </Typography>
        </MenuItem>
      </Menu>

      <Dialog open={loginOpen} onClose={() => setLoginOpen(false)} maxWidth="xs" fullWidth>
        <form onSubmit={handleManualLogin}>
          <DialogTitle>Sign In with Credentials</DialogTitle>
          <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, pt: 1 }}>
            {authError && (
              <Typography color="error" variant="body2">
                {authError}
              </Typography>
            )}
            <TextField
              label="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoFocus
              fullWidth
            />
            <TextField
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              fullWidth
            />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setLoginOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={isSwitching}>
              {isSwitching ? "Signing in..." : "Sign In"}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </>
  );
};
