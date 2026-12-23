import type pg from "pg";
import { isIsoDate } from "../workouts/paths";

export interface MealItemInput {
  foodName: string;
  quantity?: number | null;
  unit?: string | null;
  calories?: number | null;
  proteinG?: number | null;
  carbsG?: number | null;
  fatG?: number | null;
}

export interface MealView {
  id: string;
  mealDate: string;
  mealName: string | null;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  items: {
    id: string;
    foodName: string;
    quantity: number | null;
    unit: string | null;
    calories: number | null;
    proteinG: number | null;
    carbsG: number | null;
    fatG: number | null;
  }[];
}

function num(value: string | null): number | null {
  return value == null ? null : Number(value);
}

export async function listMeals(client: pg.PoolClient, userId: string, mealDate: string): Promise<MealView[]> {
  const { rows } = await client.query<{
    id: string;
    meal_date: string;
    meal_name: string | null;
    calories: number | null;
    protein_g: string | null;
    carbs_g: string | null;
    fat_g: string | null;
  }>(
    `SELECT id::text, meal_date::text, meal_name, calories, protein_g::text, carbs_g::text, fat_g::text
     FROM meals
     WHERE user_id = $1::uuid AND meal_date = $2::date
     ORDER BY created_at ASC`,
    [userId, mealDate],
  );

  const meals: MealView[] = [];
  for (const row of rows) {
    const items = await client.query<{
      id: string;
      food_name: string;
      quantity: string | null;
      unit: string | null;
      calories: number | null;
      protein_g: string | null;
      carbs_g: string | null;
      fat_g: string | null;
    }>(
      `SELECT id::text, food_name, quantity::text, unit, calories, protein_g::text, carbs_g::text, fat_g::text
       FROM meal_items WHERE meal_id = $1::uuid ORDER BY created_at ASC`,
      [row.id],
    );
    meals.push({
      id: row.id,
      mealDate: row.meal_date,
      mealName: row.meal_name,
      calories: row.calories,
      proteinG: num(row.protein_g),
      carbsG: num(row.carbs_g),
      fatG: num(row.fat_g),
      items: items.rows.map((item) => ({
        id: item.id,
        foodName: item.food_name,
        quantity: num(item.quantity),
        unit: item.unit,
        calories: item.calories,
        proteinG: num(item.protein_g),
        carbsG: num(item.carbs_g),
        fatG: num(item.fat_g),
      })),
    });
  }
  return meals;
}

function sumKnown(values: (number | null)[]): number | null {
  const known = values.filter((value): value is number => value != null);
  if (!known.length) return null;
  return Math.round(known.reduce((sum, value) => sum + value, 0) * 10) / 10;
}

export async function createMeal(
  client: pg.PoolClient,
  userId: string,
  input: {
    mealDate: string;
    mealName?: string | null;
    calories?: number | null;
    proteinG?: number | null;
    carbsG?: number | null;
    fatG?: number | null;
    items?: MealItemInput[];
  },
): Promise<MealView> {
  if (!isIsoDate(input.mealDate)) throw new Error("Pick a date");
  const items = (input.items ?? []).filter((item) => item.foodName.trim());
  const calories = input.calories ?? (sumKnown(items.map((item) => item.calories ?? null)) as number | null);
  const proteinG = input.proteinG ?? sumKnown(items.map((item) => item.proteinG ?? null));
  const carbsG = input.carbsG ?? sumKnown(items.map((item) => item.carbsG ?? null));
  const fatG = input.fatG ?? sumKnown(items.map((item) => item.fatG ?? null));

  const inserted = await client.query<{ id: string }>(
    `INSERT INTO meals (user_id, meal_date, meal_name, calories, protein_g, carbs_g, fat_g, source)
     VALUES ($1::uuid, $2::date, $3, $4, $5, $6, $7, 'manual')
     RETURNING id::text`,
    [
      userId,
      input.mealDate,
      input.mealName?.trim() || null,
      calories == null ? null : Math.round(calories),
      proteinG,
      carbsG,
      fatG,
    ],
  );
  const mealId = inserted.rows[0]!.id;
  for (const item of items) {
    await client.query(
      `INSERT INTO meal_items (
         user_id, meal_id, food_name, quantity, unit, calories, protein_g, carbs_g, fat_g
       ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9)`,
      [
        userId,
        mealId,
        item.foodName.trim(),
        item.quantity ?? null,
        item.unit?.trim() || null,
        item.calories == null ? null : Math.round(item.calories),
        item.proteinG ?? null,
        item.carbsG ?? null,
        item.fatG ?? null,
      ],
    );
  }
  const meals = await listMeals(client, userId, input.mealDate);
  const created = meals.find((meal) => meal.id === mealId);
  if (!created) throw new Error("Couldn’t save meal");
  return created;
}

export async function deleteMeal(client: pg.PoolClient, userId: string, mealId: string): Promise<void> {
  const { rowCount } = await client.query(`DELETE FROM meals WHERE id = $1::uuid AND user_id = $2::uuid`, [
    mealId,
    userId,
  ]);
  if (!rowCount) throw new Error("Meal not found");
}

/** Sum meal totals for a day. A day with no meals stays null, not zero. */
export function mealDayTotals(meals: MealView[]): {
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
} {
  if (!meals.length) return { calories: null, proteinG: null, carbsG: null, fatG: null };
  return {
    calories: sumKnown(meals.map((meal) => meal.calories)),
    proteinG: sumKnown(meals.map((meal) => meal.proteinG)),
    carbsG: sumKnown(meals.map((meal) => meal.carbsG)),
    fatG: sumKnown(meals.map((meal) => meal.fatG)),
  };
}
