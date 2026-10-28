import { Directive, inject, input, TemplateRef } from '@angular/core';
import { AppTableCellContext } from '../models/table.model';

/**
 * Structural directive applied to ng-template elements to define custom cell templates for AppTable.
 * Carries a required readonly array of T to establish strict template type inference for let-row contexts.
 */
@Directive({
  selector: 'ng-template[appTableCell]',
})
export class AppTableCellDirective<T> {
  /**
   * The unique column key matching the custom column definition in AppTable.
   */
  public readonly appTableCell = input.required<string>();

  /**
   * Type carrier input receiving the parent's data array to infer generic type T in template expressions.
   */
  public readonly appTableCellType = input.required<readonly T[]>();

  /**
   * Reference to the projected ng-template with strict AppTableCellContext typing.
   */
  public readonly templateRef = inject(TemplateRef<AppTableCellContext<T>>);

  /**
   * Type guard method enabling Angular template type-checking to infer AppTableCellContext<T> for let-variables.
   *
   * @param _dir - The directive instance.
   * @param ctx - The raw template context object.
   * @returns True asserting context is AppTableCellContext<T>.
   */
  public static ngTemplateContextGuard<T>(
    _dir: AppTableCellDirective<T>,
    ctx: unknown,
  ): ctx is AppTableCellContext<T> {
    return ctx !== undefined;
  }
}
