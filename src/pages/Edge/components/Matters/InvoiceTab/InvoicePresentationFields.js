import React, { useEffect, useRef, useState } from "react";
import { Alert, Button, Input, Spinner } from "reactstrap";
import { getInvoicePresentationOptions } from "../../../apis";

const retainedOrSingle = (options, selected) => {
  if (selected != null && options.some((option) => option.id === selected)) return selected;
  return options.length === 1 ? options[0].id : null;
};
const bankLabel = (bank) => [bank.bankAccountName, bank.bankName, bank.accountType === "TRUST" ? "Trust account" : bank.accountType === "GENERAL" ? "General account" : "", bank.accountNumber && `ending ${bank.accountNumber.slice(-4)}`]
  .filter(Boolean).join(" · ");

/** Paired invoice defaults with explicit user overrides. Loading never clears an existing draft selection. */
const InvoicePresentationFields = ({ matterId, invoiceId, values, setValues, disabled, onStatusChange }) => {
  const [options, setOptions] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [retry, setRetry] = useState(0);
  const latestValues = useRef(values);
  latestValues.current = values;

  useEffect(() => {
    if (disabled) {
      setLoading(false);
      setError("");
      return undefined;
    }
    if (!matterId) return undefined;
    let active = true;
    setLoading(true);
    setError("");
    setWarning("");
    getInvoicePresentationOptions(matterId, invoiceId)
      .then(({ data }) => {
        if (!active) return;
        if (!data.success || !data.data) throw new Error("Unable to load invoice options.");
        const next = data.data;
        const saved = latestValues.current;
        if ((saved.taxInvoiceLetterheadId != null && !next.letterheads.some((option) => option.id === saved.taxInvoiceLetterheadId))
          || (saved.bankAccountId != null && !next.banks.some((option) => option.id === saved.bankAccountId)))
          setWarning("A saved invoice option is unavailable. Choose an available option before generating the invoice.");
        setOptions(next);
        setValues((previous) => {
          const head = retainedOrSingle(next.letterheads, previous.taxInvoiceLetterheadId);
          const profileBank = next.letterheads.find((option) => option.id === head)?.bankAccountId;
          const savedBankValid = next.banks.some((bank) => bank.id === previous.bankAccountId);
          return { ...previous, taxInvoiceLetterheadId: head,
            bankAccountId: savedBankValid ? previous.bankAccountId
              : profileBank != null ? (next.banks.some((bank) => bank.id === profileBank) ? profileBank : null)
              : retainedOrSingle(next.banks, null) };
        });
      })
      .catch((failure) => {
        if (active) setError(failure?.response?.data?.message || "Unable to load invoice options. Retry before continuing.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [matterId, invoiceId, disabled, retry, setValues]);

  const headId = values.taxInvoiceLetterheadId;
  const bankId = values.bankAccountId;
  const profileBankId = options?.letterheads.find((option) => option.id === headId)?.bankAccountId;
  const unavailableProfileBank = profileBankId != null && !options.banks.some((bank) => bank.id === profileBankId);
  useEffect(() => {
    const valid = disabled || (!loading && !error && options
      && options.letterheads.some((option) => option.id === headId)
      && options.banks.some((option) => option.id === bankId));
    onStatusChange({ loading: !disabled && loading, error: disabled ? "" : error, valid: !!valid });
  }, [loading, error, options, headId, bankId, disabled, onStatusChange]);

  if (disabled) return (
    <div className="row m-2">
      <div className="col-md-6"><label>Tax Invoice Letterhead</label><p>{values.taxInvoiceLetterheadName || "Existing site logo"}</p></div>
      <div className="col-md-6"><label>Bank Details</label><p>{values.invoiceBankDetails ? bankLabel(values.invoiceBankDetails) : "Legacy invoice bank details"}</p></div>
    </div>
  );

  return (
    <div className="m-2 border rounded p-3" aria-busy={loading}>
      {loading && <div role="status"><Spinner size="sm" className="me-2" />Loading invoice options…</div>}
      {error && <Alert color="danger">{error} <Button color="link" size="sm" onClick={() => setRetry((previous) => previous + 1)}>Retry</Button></Alert>}
      {!loading && !error && options?.selectionReason === "SITE_DEFAULT" && <Alert color="warning">
        No letterhead matches this matter’s type/subtype. The site default has been selected.
      </Alert>}
      {!loading && !error && options?.letterheads.length === 0 && <Alert color="danger">
        No matching or default tax invoice letterhead is configured. Contact your administrator.
      </Alert>}
      {warning && <Alert color="warning">{warning}</Alert>}
      {!loading && !error && unavailableProfileBank && <Alert color="warning">
        The profile's default bank account is unavailable. Select replacement bank details below, or ask an administrator to update the profile.
      </Alert>}
      {!loading && !error && options && (
        <div className="row">
          <div className="col-md-6">
            <label htmlFor="invoice-letterhead" className="form-label">Tax Invoice Letterhead {options.letterheads.length > 1 && <span className="text-danger">*</span>}</label>
            {options.letterheads.length === 0 ? <p className="mb-0 text-muted">Not configured</p> : (
              <Input id="invoice-letterhead" type="select" value={headId ?? ""} disabled={options.letterheads.length === 1}
                required={options.letterheads.length > 1}
                onChange={(event) => {
                  const id = event.target.value ? Number(event.target.value) : null;
                  const profileBank = options.letterheads.find((option) => option.id === id)?.bankAccountId;
                  setValues((previous) => ({ ...previous, taxInvoiceLetterheadId: id,
                    bankAccountId: profileBank != null
                      ? (options.banks.some((bank) => bank.id === profileBank) ? profileBank : null)
                      : retainedOrSingle(options.banks, null) }));
                }}>
                <option value="">Select a letterhead</option>
                {options.letterheads.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
              </Input>
            )}
          </div>
          <div className="col-md-6">
            <label htmlFor="invoice-bank" className="form-label">Bank Details {options.banks.length > 1 && <span className="text-danger">*</span>}</label>
            {options.banks.length === 0 ? <p className="text-danger mb-0" role="alert">No bank account is configured for this site. Ask an administrator to add one.</p> : (
              <Input id="invoice-bank" type="select" value={bankId ?? ""} disabled={options.banks.length === 1 && options.banks[0].id === bankId}
                required={options.banks.length > 1}
                onChange={(event) => setValues((previous) => ({ ...previous, bankAccountId: event.target.value ? Number(event.target.value) : null }))}>
                <option value="">Select bank details</option>
                {options.banks.map((option) => <option key={option.id} value={option.id}>{bankLabel(option)}</option>)}
              </Input>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
export default InvoicePresentationFields;
