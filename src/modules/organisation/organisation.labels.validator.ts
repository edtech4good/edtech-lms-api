import joi from "joi";
import { RequestValidator } from "../../models/RequestValidator";
import { labelChangesBody } from "../school/school.request.validator";

/**
 * The tier labels of an organisation (`PUT /organisation/labels/:organisationid`): the same body, with the same rules, as a
 * school's (`PUT /school/labels/:schoolid`): a preset by name, the organisation's own label for any of the four tiers, and
 * whether a tier holding one item is hidden. At least one key is sent; `null` clears a preset or the own labels.
 */
export const updateorganisationlabels: RequestValidator = {
  params: joi.object().keys({
    organisationid: joi.string().required().uuid().label("Organisation ID"),
  }),
  body: labelChangesBody,
};
