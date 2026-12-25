import { json } from './_common.js';

export const onRequestGet = ({ request }) => json(request, { ok: true });
