import joi, { ObjectSchema } from "joi";
import { RequestValidator } from "../models/RequestValidator";

/**
 * The one bound of a points field, in every create, `PUT` and partial edit that takes one: a whole number from 0 to 100000,
 * and a number, never a numeric string (strict, so a string cannot slip past a rule over the combined values).
 */
export const pointsField = (label: string): joi.NumberSchema => joi.number().strict().integer().min(0).max(100000).label(label);

/**
 * The request shape of a partial edit: the path of the row's own `PUT`, and a body that is any non-empty subset of the
 * `fields` named, each under exactly the rule the `PUT` gives it (the rule is taken from the `PUT`'s own schema, so the
 * two cannot drift apart). A key that is not named (the parent id, the order, anything else) is refused as unknown, and
 * so is an empty body.
 */
export const patchOf = (put: RequestValidator, fields: string[], overrides: Record<string, joi.Schema> = {}): RequestValidator => {
  const body = put.body as ObjectSchema;
  const keys: Record<string, joi.Schema> = {};
  for (const field of fields) {
    keys[field] = (overrides[field] ?? body.extract(field)).optional();
  }
  // no defaults: a default the `PUT` gives a field must not make an empty body look like it names one
  return { params: put.params, body: joi.object().keys(keys).min(1).prefs({ noDefaults: true }) };
};
