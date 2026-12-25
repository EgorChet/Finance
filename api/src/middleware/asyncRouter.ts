import { Router, type NextFunction, type Request, type RequestHandler, type Response } from "express";

/** Express 4 ignores a rejected promise and the request hangs for ever: hand it to the error handler. */
function forwardRejection(handler: RequestHandler): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = handler(req, res, next) as unknown;
    if (result instanceof Promise) result.catch(next);
  };
}

/** A Router whose async route handlers may throw. Use it instead of Router() everywhere. */
export function asyncRouter(): Router {
  const router = Router();
  for (const method of ["get", "post", "put", "delete"] as const) {
    const add = router[method].bind(router) as (path: string, ...handlers: RequestHandler[]) => Router;
    (router as unknown as Record<string, unknown>)[method] = (path: string, ...handlers: RequestHandler[]) =>
      add(path, ...handlers.map(forwardRejection));
  }
  return router;
}
