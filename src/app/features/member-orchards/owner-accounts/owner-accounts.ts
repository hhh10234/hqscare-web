import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { CreateOrchardOwnerCommand, OrchardOwnerDto, PaginationMetadata } from '@api/models';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FeatureError, featureError, controlError } from '@core/http/utils/form-error.util';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { orchardUrl } from '@core/routing/utils/route-url.util';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import { Button, ButtonDirective } from 'primeng/button';
import { Tag } from 'primeng/tag';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Password } from 'primeng/password';
import { MemberOrchardsService } from '../services/member-orchards.service';
import { trimmedText } from '../utils/orchard-form.util';

@Component({
  selector: 'app-owner-accounts',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    InputText,
    Message,
    Password,
    Tag,
    AppTableComponent,
    AppTableCellDirective,
    AppPaginationComponent,
  ],
  templateUrl: './owner-accounts.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerAccounts implements OnInit {
  private readonly service = inject(MemberOrchardsService);
  private readonly destroy = inject(DestroyRef);
  private sequence = 0;
  protected readonly pageSize = signal<PageSize>(25);
  protected readonly loadFailed = signal(false);
  protected readonly registry = ROUTES_REGISTRY;
  protected readonly detailUrl = orchardUrl;
  protected readonly controlError = controlError;
  protected readonly form = new FormGroup({
    username: new FormControl('', {
      nonNullable: true,
      validators: [
        trimmedText(50, true),
        Validators.minLength(3),
        Validators.pattern(/^[a-zA-Z0-9_.-]+$/),
      ],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [trimmedText(256, true), Validators.email],
    }),
    fullName: new FormControl('', { nonNullable: true, validators: trimmedText(100, true) }),
    phoneNumber: new FormControl('', {
      nonNullable: true,
      validators: [trimmedText(20, true), Validators.pattern(/^\+?[0-9]{8,15}$/)],
    }),
    initialPassword: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.minLength(8),
        Validators.pattern(/[A-Z]/),
        Validators.pattern(/[a-z]/),
        Validators.pattern(/[0-9]/),
        Validators.pattern(/[!?*.@#$%^&+=]/),
      ],
    }),
  });
  protected readonly fields = [
    {
      key: 'username',
      label: 'Username',
      type: 'text',
      hint: 'Use 3–50 letters, digits, underscores, periods or hyphens.',
    },
    { key: 'email', label: 'Email', type: 'email', hint: '' },
    { key: 'fullName', label: 'Full name', type: 'text', hint: '' },
    {
      key: 'phoneNumber',
      label: 'Phone number',
      type: 'tel',
      hint: 'Use 8–15 digits, optionally starting with +.',
    },
  ] satisfies { key: keyof CreateOrchardOwnerCommand; label: string; type: string; hint: string }[];
  protected readonly rows = signal<OrchardOwnerDto[]>([]);
  protected readonly page = signal<PaginationMetadata | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly created = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly loadError = signal<FeatureError | null>(null);
  protected readonly formTick = signal(0);

  constructor() {
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.error.set(null);
      this.created.set(false);
    });
  }

  ngOnInit(): void {
    void this.load();
  }

  /**
   * Reads all account statuses, including accounts with no orchard, one page at a time.
   * @param pageNumber - One-based backend page number.
   * @returns {Promise<void>} Completion of the latest account list request.
   */
  protected async load(pageNumber = 1): Promise<void> {
    if (
      !Number.isSafeInteger(pageNumber) ||
      pageNumber < 1 ||
      (pageNumber - 1) * this.pageSize() > 2147483647
    )
      return;
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.loadFailed.set(false);
    this.loadError.set(null);
    try {
      const result = await this.service.owners({
        PageNumber: pageNumber,
        PageSize: this.pageSize(),
      });
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.rows.set(result.items);
      this.page.set(result.metadata);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) {
        this.loadFailed.set(true);
        this.rows.set([]);
        this.page.set(null);
        this.loadError.set(featureError(error));
      }
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Applies the shared paginator event and resets the page when the row count changes.
   * @param event - Zero-based page and supported number of rows.
   * @returns {Promise<void>} Completion of the selected owner-directory request.
   */
  protected async paginate(event: PageChangeEvent): Promise<void> {
    if (
      !isValidPageSize(event.pageSize) ||
      !Number.isSafeInteger(event.pageIndex) ||
      event.pageIndex < 0
    )
      return;
    const pageNumber = event.pageSize === this.pageSize() ? event.pageIndex + 1 : 1;
    if ((pageNumber - 1) * event.pageSize > 2147483647) return;
    this.pageSize.set(event.pageSize);
    await this.load(pageNumber);
  }

  /**
   * Creates an owner account with exactly the five generated fields and clears the password after success.
   * @returns {Promise<void>} Completion of account creation and list refresh.
   */
  protected async submit(): Promise<void> {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.form.disable({ emitEvent: false });
    this.saving.set(true);
    this.error.set(null);
    this.created.set(false);
    const raw = this.form.getRawValue();
    const body: CreateOrchardOwnerCommand = {
      username: raw.username.trim(),
      email: raw.email.trim(),
      fullName: raw.fullName.trim(),
      phoneNumber: raw.phoneNumber.trim(),
      initialPassword: raw.initialPassword,
    };
    try {
      await this.service.createOwner({ body });
      if (this.destroy.destroyed) return;
      this.form.reset();
      this.created.set(true);
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed)
        this.error.set(
          featureError(error, {
            [API_ERROR_CODES.User_UsernameAlreadyExists]: 'username',
            [API_ERROR_CODES.User_EmailAlreadyExists]: 'email',
            [API_ERROR_CODES.User_PhoneNumberAlreadyExists]: 'phoneNumber',
          }),
        );
    } finally {
      if (!this.destroy.destroyed) {
        this.form.enable({ emitEvent: false });
        this.saving.set(false);
      }
    }
  }
}
