import { snackbar } from '$features/ui/snackbar/store';
import { siteApi } from '../../api/site.svelte';
import { areRedirectRowsEqual, mapRedirectIssues, trimRedirectRows, type RedirectDraftRow } from './manage-utils';

export class RedirectsDraft {
  rows = $state<RedirectDraftRow[]>([]);
  savedRows = $state<RedirectDraftRow[]>([]);
  errors = $state<Record<string, string>>({});
  isSaving = $state(false);
  isLoaded = $state(false);
  hasChanges = $derived(!areRedirectRowsEqual(trimRedirectRows(this.rows), this.savedRows));

  async load() {
    const result = await siteApi.loadRedirects();

    if (!result) return;

    this.applySaved();
    this.isLoaded = true;
  }

  addRow() {
    this.rows.push({ fromPath: '', toPath: '', permanent: true });
  }

  removeRow(index: number) {
    this.rows.splice(index, 1);
    this.errors = {};
  }

  clearError(index: number, field: 'fromPath' | 'toPath') {
    delete this.errors[`${index}.${field}`];
    siteApi.clearError(`redirects.${index}.${field}`);
  }

  discard() {
    this.rows = this.savedRows.map((row) => ({ ...row }));
    this.errors = {};
    siteApi.resetErrors();
  }

  async save() {
    siteApi.resetErrors();
    this.rows = trimRedirectRows(this.rows);
    this.errors = mapRedirectIssues(this.rows);

    if (Object.keys(this.errors).length > 0) return;

    this.isSaving = true;

    const result = await siteApi.saveRedirects({ redirects: this.rows });

    this.isSaving = false;

    if (!result) return;

    this.applySaved();
    snackbar.success('site.snackbar.redirects_saved');
  }

  private applySaved() {
    const records = siteApi.redirects ?? [];

    this.savedRows = records.map((record) => ({
      fromPath: record.fromPath,
      toPath: record.toPath,
      permanent: record.permanent
    }));
    this.rows = this.savedRows.map((row) => ({ ...row }));
    this.errors = {};
  }
}
