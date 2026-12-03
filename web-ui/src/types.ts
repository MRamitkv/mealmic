export type User = { id: string; email: string; display_name: string };

export type TokenResponse = {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: User;
};
