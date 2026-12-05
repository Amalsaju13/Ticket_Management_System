import React from "react";
import { Alert, AlertTitle, Button } from "@mui/material";

interface ErrorBannerProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  onClose?: () => void;
}

export const ErrorBanner: React.FC<ErrorBannerProps> = ({
  title = "Something went wrong",
  message,
  onRetry,
  onClose,
}) => {
  return (
    <Alert
      severity="error"
      onClose={onClose}
      action={
        onRetry ? (
          <Button color="inherit" size="small" onClick={onRetry}>
            Retry
          </Button>
        ) : undefined
      }
      sx={{ mb: 2 }}
    >
      <AlertTitle>{title}</AlertTitle>
      {message}
    </Alert>
  );
};
