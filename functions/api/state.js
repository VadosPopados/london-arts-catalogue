import { state } from "./_lib.js";
export const onRequestGet = async ({ env, data }) => Response.json(await state(env, data.email));
