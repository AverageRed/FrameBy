export const workspaceLocked = () =>
  /^(1|true)$/i.test(process.env.FRAMEBY_WORKSPACE_LOCK ?? "") || Boolean(process.env.FRAMEBY_ADMIN_PASSWORD);

export const signupDisabled = () => /^(1|true)$/i.test(process.env.DISABLE_SIGNUP ?? "");
