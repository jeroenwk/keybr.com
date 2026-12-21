import {
  type AnyUser,
  usePageData,
  type UserDetails,
} from "@keybr/pages-shared";
import { AccountSection } from "./AccountSection.tsx";
import { useAccountActions, useSignInActions } from "./actions.ts";
import { DesktopAccountPage, getDesktopBridge } from "./DesktopAccountPage.tsx";
import { OnlineAccountPage } from "./OnlineAccountPage.tsx";
import { SignInSection } from "./SignInSection.tsx";

export function AccountPage() {
  const { user, publicUser, shared, onlineLogin } = usePageData();
  if (onlineLogin) {
    // Server mode: people sign in with their keybr.com account.
    return <OnlineAccountPage user={user} />;
  }
  if (shared) {
    // Desktop app, opened from another computer on the local network.
    return <DesktopAccountPage bridge={null} shared={true} />;
  }
  if (getDesktopBridge() != null) {
    // Desktop app: a local profile for each keybr.com account.
    return (
      <DesktopAccountPage
        bridge={getDesktopBridge()}
        profileName={publicUser.name}
      />
    );
  }
  if (user != null) {
    return <AccountSectionWithActions user={user} publicUser={publicUser} />;
  } else {
    return <SignInSectionWithActions />;
  }
}

function AccountSectionWithActions(props: {
  user: UserDetails;
  publicUser: AnyUser;
}) {
  const { user, publicUser, actions } = useAccountActions(props);
  return (
    <AccountSection user={user} publicUser={publicUser} actions={actions} />
  );
}

function SignInSectionWithActions() {
  const { actions } = useSignInActions();
  return <SignInSection actions={actions} />;
}
