// Never put a member's activity or financial data in a shared HTTP cache.
export const privateJson=body=>Response.json(body,{headers:{'Cache-Control':'private, no-store'}})
