import React from "react";
import { Link } from "react-router-dom";
import { AppHeader } from "@dynatrace/strato-components/layouts";

export const Header = () => {
  return (
    <AppHeader>
      <AppHeader.Navigation>
        <AppHeader.Logo as={Link} to="/" appName="Operations Client Health" />
        <AppHeader.NavigationItem as={Link} to="/">
          Customer health
        </AppHeader.NavigationItem>
        <AppHeader.NavigationItem as={Link} to="/client">
          Client detail
        </AppHeader.NavigationItem>
        <AppHeader.NavigationItem as={Link} to="/traceroute">
          Trace route
        </AppHeader.NavigationItem>
      </AppHeader.Navigation>
    </AppHeader>
  );
};
