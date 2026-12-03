export type User = { id: string; email: string; display_name: string };

export type TokenResponse = {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: User;
};

export type Sex = "male" | "female";
export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";
export type Goal = "lose" | "maintain" | "gain";

export type ProfileRequest = {
  age: number;
  sex: Sex;
  height_ft: number;
  height_in: number;
  weight_lb: number;
  activity_level: ActivityLevel;
  goal: Goal;
};

export type Targets = {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sugar_g_max: number;
  saturated_fat_g_max: number;
};

export type ProfileResponse = ProfileRequest & {
  user_id: string;
  display_name: string | null;
  targets: Targets;
  updated_at: string;
};
