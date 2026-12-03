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
  first_name: string | null;
  middle_name: string | null;
  last_name: string | null;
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

export type MealType = "breakfast" | "lunch" | "dinner" | "snack";
export type Unit = "cup" | "tbsp" | "tsp" | "fl_oz" | "oz" | "ml" | "g" | "piece" | "slice" | "bowl" | "serving";

export type Nutrients = {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sugar_g: number;
  saturated_fat_g: number;
  sodium_mg: number;
  potassium_mg: number;
  calcium_mg: number;
  iron_mg: number;
  vitamin_a_mcg: number;
  vitamin_c_mg: number;
  vitamin_d_mcg: number;
  vitamin_b12_mcg: number;
};

export type FoodItem = { name: string; quantity: number; unit: Unit; nutrients: Nutrients };

export type EstimateResponse = { text: string; items: FoodItem[]; totals: Nutrients; disclaimer: string };

export type EntryResponse = {
  id: string;
  raw_text: string;
  eaten_at: string;
  entry_date: string;
  meal_type: MealType;
  items: FoodItem[];
  totals: Nutrients;
  created_at: string;
  updated_at: string;
};

export type SummaryResponse = {
  date: string;
  targets: Targets | null;
  totals: Nutrients;
  by_meal: Record<MealType, number>;
  entry_count: number;
};

export type DaySummary = {
  date: string;
  totals: Nutrients;
  by_meal: Record<MealType, number>;
  entry_count: number;
};

export type RangeSummaryResponse = { start: string; end: string; targets: Targets | null; days: DaySummary[] };

export type Intensity = "light" | "moderate" | "vigorous";

export type EstimatedActivity = {
  activity: string;
  duration_min: number;
  met: number;
  intensity: Intensity;
  calories_burned: number;
  assumptions: string[];
};

/** Either questions (the AI needs more detail; activities is empty) or one or more activities. */
export type ExerciseEstimateResponse = {
  text: string; // the description plus any answers: save this as raw_text
  questions: string[];
  activities: EstimatedActivity[];
  disclaimer: string;
};

export type ExerciseAnswer = { question: string; answer: string };

export type ExerciseEntry = {
  id: string;
  raw_text: string;
  activity: string;
  duration_min: number;
  met: number;
  intensity: Intensity;
  calories_burned: number;
  performed_at: string;
  entry_date: string;
  created_at: string;
  updated_at: string;
};

export type ExerciseDay = { date: string; calories_burned: number; duration_min: number; entry_count: number };
export type ExerciseRangeResponse = { start: string; end: string; days: ExerciseDay[] };
