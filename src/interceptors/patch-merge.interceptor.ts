import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { Observable } from "rxjs";
import { ContentKind, findOwned } from "src/business/content-scope";
import { orgOf } from "src/decorators/org.decorator";

/**
 * Turns a partial edit into the whole body the row's `PUT` takes: the row named in the path is loaded in the caller's
 * scope (a row that is another organisation's, an unowned one, a deleted one and a missing one are all the same 404),
 * and the fields the request names are laid over what it holds. The business rules and the update that follow are
 * the `PUT`'s own, run over the whole body.
 *
 * `fields` are the row's columns the `PUT` body carries; the request may only name some of them (patch-body.ts).
 */
@Injectable()
export class PatchMergeInterceptor implements NestInterceptor {
  constructor(
    private readonly kind: ContentKind,
    private readonly idParam: string,
    private readonly fields: string[],
    /** A rule over the whole merged body (what the fields rule cannot say alone); it throws a ValidationException to refuse. */
    private readonly check?: (merged: Record<string, unknown>) => void,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const request = context.switchToHttp().getRequest();
    const row = await findOwned(orgOf(request.user), this.kind, request.params?.[this.idParam], { where: { isdeleted: false } });
    const stored: Record<string, unknown> = {};
    for (const field of this.fields) {
      stored[field] = (row as unknown as Record<string, unknown>)[field];
    }
    const merged = { ...stored, ...request.body };
    this.check?.(merged);
    request.body = merged;
    return next.handle();
  }
}
