import { normalizeInvoiceServiceLine } from "./utils/invoiceServiceLines";
import axios from "axios";
import Cookies from "js-cookie";
import { jwtDecode } from "jwt-decode";
import { toast } from "react-toastify";
import { v1 as uuidv1 } from "uuid";

// Empty string, not undefined, when the variable is unset - which is how the
// production build is now configured. Every caller builds URLs as
// `${API_BASE_URL}${path}` with a leading-slash path, so an empty base gives a
// relative URL that resolves against whatever origin served the page, and
// undefined would give the string "undefined/api/...".
//
// Calling its own origin is what makes one build work on both uat and prod,
// and makes a mixed-content block structurally impossible: an HTTPS page
// cannot produce an HTTP request this way. Each environment's web server
// already proxies /api to the backend - that is how prod works today.
export const API_BASE_URL = process.env.REACT_APP_API_BASE_URL ?? "";
export const XERO_APP_CONNECTION_URL =
  process.env.REACT_APP_XERO_APP_CONNECTION_URL ?? "";

// Exported so trustApis.js can use the same instance. That matters: the
// interceptors below attach the bearer token and handle session timeout, and a
// second axios instance created elsewhere would have neither - trust calls
// would go out unauthenticated and an expired session would never be cleaned
// up.
export const API = axios.create({
  baseURL: API_BASE_URL,
});

export const SESSION_TOKEN_KEY = "veetoSessionToken";
export const SIGNED_OUT_MESSAGE_KEY = "veetoSignedOutMessage";

const AUTH_401_EXCLUDED_PATHS = [
  "/api/auth/signin",
  "/api/auth/reset-password",
  "/api/auth/update-temp-password",
  "/api/auth/session/logout",
  "/api/auth/session/timeout",
];

// A rejected request on these pages must not reload them.
const SIGNED_OUT_PAGES = ["/login", "/logout", "/forgot-password", "/reset-password", "/register", "/admin-portal"];

const isOnSignedOutPage = () =>
  SIGNED_OUT_PAGES.some((page) => window.location.pathname.includes(page));

let signingOut = false;

const isExcludedFromForcedSignOut = (url = "") =>
  AUTH_401_EXCLUDED_PATHS.some((path) => url.includes(path));

const extractBearerToken = (headers) => {
  if (!headers) return null;
  const authHeader =
    typeof headers.get === "function"
      ? headers.get("Authorization")
      : headers.Authorization || headers.authorization;
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  return authHeader.slice(7).trim() || null;
};

const cleaningFunc = ({ reportTimeout = true } = {}) => {
  // Tell the server the session timed out before clearing anything, otherwise
  // the row stays open until the sweep closes it as merely expired and the
  // history cannot tell a timeout from a closed browser. Skip this on a 401
  // so forced logouts and locked accounts keep their server-recorded reason.
  //
  // Sent with the bare axios instance: this runs from inside the interceptor,
  // and going back through API here would re-enter it.
  if (reportTimeout) {
    const sessionToken = window.localStorage.getItem(SESSION_TOKEN_KEY);

    if (sessionToken) {
      axios
        .post(
          `${API_BASE_URL}/api/auth/session/timeout?sessionToken=${encodeURIComponent(sessionToken)}`
        )
        .catch(() => {
          // Best effort. The sweep closes it either way.
        });
    }
  }

  Cookies.remove("userJWT");
  Cookies.remove("userId");
  window.localStorage.clear();
  window.location.href = "/";
};

API.interceptors.request.use((req) => {
  if (Cookies.get("userJWT") && !req.url.includes("signin")) {
    if (jwtDecode(Cookies.get("userJWT")).exp > Date.now() / 1000) {
      req.headers["Authorization"] = `Bearer ${Cookies.get("userJWT")}`;
      return req;
    } else {
      let isLoggedOut = window.sessionStorage.getItem("alreadyLoggedOut");
      if (isLoggedOut) {
        cleaningFunc();
      } else {
        toast.error("Session Expired");
        window.sessionStorage.setItem("alreadyLoggedOut", true);
        cleaningFunc();
      }
    }
  } else {
    return req;
  }
});

API.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401 && !isExcludedFromForcedSignOut(error.config?.url)) {
      const sentToken = extractBearerToken(error.config?.headers);
      const currentToken = Cookies.get("userJWT");
      // With a cookie, only a rejection of that same token counts: a late reply for an older one
      // must not end a newer login. Without one, another tab has already signed out.
      const rejected = currentToken ? sentToken === currentToken : !isOnSignedOutPage();
      if (rejected && !signingOut) {
        signingOut = true;
        window.sessionStorage.setItem("alreadyLoggedOut", "true");
        window.sessionStorage.setItem(
          SIGNED_OUT_MESSAGE_KEY,
          "You've been signed out. Please sign in again."
        );
        cleaningFunc({ reportTimeout: false });
      }
    }
    return Promise.reject(error);
  }
);

const config = {
  headers: {
    "content-type": "multipart/form-data",
  },
};

// APIS

let initialFilters = {
  name: "",
  sortOn: "",
  sortType: "",
  pageNo: 0,
  pageSize: 25,
};

export const loginUser = (loginData) => API.post(`/api/auth/signin`, loginData);
export const userProfile = () => API.get(`/api/user/${Cookies.get("userId")}`);
export const changePassword = (formData) =>
  API.post(`/api/user/password`, {
    requestId: uuidv1(),
    data: {
      ...formData,
      userId: Cookies.get("userId"),
    },
  });

export const resetPassword = (formData) =>
  API.post(`/api/auth/reset-password`, {
    requestId: uuidv1(),
    data: formData,
  });

export const updateTempPassword = (formData) =>
  API.post(`/api/auth/update-temp-password`, {
    requestId: uuidv1(),
    data: formData,
  });

export const fetchMetaData = () =>
  API.get(`/api/metadata/?requestId=${uuidv1()}`);

export const fetchMetaTab = () =>
  API.get(`/api/metadata/matter_type/tab_details?requestId=${uuidv1()}`);

export const fetchEnums = () =>
  API.get(`/api/metadata/enum?requestId=${uuidv1()}`);

export const fetchMatterRole = () =>
  API.get(`/api/metadata/matter_type?requestId=${uuidv1()}`);

export const fetchPaymentTypes = () =>
  API.get(`/api/metadata/payment_type?requestId=${uuidv1()}`);

export const fetchCountryAndStates = () =>
  API.get(`/api/dropdown/countries?requestId=${uuidv1()}`);

export const fetchSuburbAndPostcode = () =>
  API.get(`/api/postcode?requestId=${uuidv1()}`);

export const siteChange = (data) => API.post("/api/user/switch-site", data);
export const generatePrecedentApi = (obj) =>
  API.get(
    `/api/document/generatePrecedentDocument?precedentId=${
      obj.docId
    }&matterId=${obj.matterId}&basePrecedentId=${
      obj.basePrecedentId || ""
    }&isForm=${obj.isForm ? "true" : "false"}&requestId=${uuidv1()}`,
    {
      responseType: "blob",
    }
  );

export const generatePrecedentDocumentsApi = (payload) =>
  API.post("/api/document/generatePrecedentDocuments", payload, { timeout: 0 });

const taxInvoiceLetterheadsUrl = "/api/tax-invoice-letterheads";
export const getTaxInvoiceLetterheads = () => API.get(taxInvoiceLetterheadsUrl);
export const getTaxInvoiceLetterheadImage = (id) =>
  API.get(`${taxInvoiceLetterheadsUrl}/${id}/image`, { responseType: "blob" });
export const saveTaxInvoiceLetterhead = (formData, id) =>
  id == null
    ? API.post(taxInvoiceLetterheadsUrl, formData)
    : API.put(`${taxInvoiceLetterheadsUrl}/${id}`, formData);
export const deleteTaxInvoiceLetterhead = (id) => API.delete(`${taxInvoiceLetterheadsUrl}/${id}`);

// Admin section update preferred (BankAccount, Address, and TaxDisclaimer)
export const updatePreferred = (formData) =>
  API.patch("/api/siteinfo", {
    requestId: uuidv1(),
    data: {
      preferredBankAccountId: formData.preferredBankAccountId
        ? formData.preferredBankAccountId
        : null,
      preferredAddressId: formData.preferredAddressId
        ? formData.preferredAddressId
        : null,
      preferredDisclaimerId: formData.preferredDisclaimerId
        ? formData.preferredDisclaimerId
        : null,
      defaultTemplateId: formData.defaultTemplateId
        ? formData.defaultTemplateId
        : null,
      ...(formData.limitedLiabilityNotice !== undefined
        ? { limitedLiabilityNotice: formData.limitedLiabilityNotice }
        : {}),
    },
  });

// Matters
export const getMattersList = (filters) =>
  API.get(
    `/api/matter?requestId=${uuidv1()}&page=${filters.pageNo || ""}&pageSize=${
      filters.pageSize || ""
    }&number=${filters.matterNumber && filters.matterNumber.trim().length >= 2 ? filters.matterNumber.trim() : ""}&archiveNumber=${
      filters.archived ? filters.archiveNumber || "" : ""
    }&status=${filters.status ? filters.status : ""}&type=${
      filters.type ? filters.type : ""
    }&instructionDate=${
      filters.instructionDate ? filters.instructionDate : ""
    }&completionDate=${
      filters.completionDate ? filters.completionDate : ""
    }&archived=${filters.archived ? true : false}&myMatters=${filters.myMatters ? true : false}&recentMatters=${filters.recentMatters ? true : false}&subType=${
      filters.subType ? filters.subType : ""
    }&contacts=${filters.contacts ? filters.contacts : ""}&letterSubject=${
      filters.letterSubject ? filters.letterSubject : ""
    }&sortOn=${filters.sortOn ? filters.sortOn : ""}&sortType=${
      filters.sortType ? filters.sortType : ""
    }`
  );

export const getMatterDetail = (id) =>
  API.get(`/api/matter/${id}?requestId=${uuidv1()}`);

export const getPrecedents = (arg) => {
  let types =
    arg.length > 0 ? arg.join(",") : ["NORMAL", "LETTER", "FORM"].join(",");
  return API.get(
    `/api/metadata/precendents?requestId=${uuidv1()}&documentType=${types}`
  );
};

export const unlinkMatterContact = (formData) =>
  API.delete(`/api/matter/contact`, {
    data: {
      requestId: uuidv1(),
      data: formData,
    },
  });

export const linkMatterContact = (formData) =>
  API.post(`/api/matter/contact`, {
    requestId: uuidv1(),
    data: formData,
  });

export const addMatter = (formData) =>
  API.post(`/api/matter`, {
    requestId: uuidv1(),
    data: formData,
  });

export const editMatter = (formData) =>
  API.put(`/api/matter`, {
    requestId: uuidv1(),
    data: formData,
  });

export const archiveMatter = (formData) =>
  API.put(`/api/matter/${formData.id}/archive`, {
    requestId: uuidv1(),
    data: formData,
  });

export const addFamilyLaw = (formData) =>
  API.post(`/api/matter/family-law`, {
    requestId: uuidv1(),
    data: formData,
  });

export const editFamilyLaw = (formData) =>
  API.put(`/api/matter/family-law`, {
    requestId: uuidv1(),
    data: formData,
  });

export const addEstate = (formData) =>
  API.post(`/api/matter/estate`, {
    requestId: uuidv1(),
    data: formData,
  });

export const editEstate = (formData) =>
  API.put(`/api/matter/estate`, {
    requestId: uuidv1(),
    data: formData,
  });

export const addLease = (formData) =>
  API.post(`/api/matter/lease`, {
    requestId: uuidv1(),
    data: formData,
  });

export const editLease = (formData) =>
  API.put(`/api/matter/lease`, {
    requestId: uuidv1(),
    data: formData,
  });

export const addConveyance = (formData) =>
  API.post(`/api/matter/conveyance`, {
    requestId: uuidv1(),
    data: formData,
  });

export const editConveyance = (formData) =>
  API.put(`/api/matter/conveyance`, {
    requestId: uuidv1(),
    data: formData,
  });

export const addBusiness = (formData) =>
  API.post(`/api/matter/business`, {
    requestId: uuidv1(),
    data: formData,
  });

export const editBusiness = (formData) =>
  API.put(`/api/matter/business`, {
    requestId: uuidv1(),
    data: formData,
  });

export const addTimeBilling = (formData) =>
  API.post(`/api/matter/time-billing`, {
    requestId: uuidv1(),
    data: formData,
  });

export const editTimeBilling = (formData) =>
  API.put(`/api/matter/time-billing`, {
    requestId: uuidv1(),
    data: formData,
  });

export const deleteTimeBilling = (ids) =>
  API.delete(`/api/matter/time-billing?timeBillIds=${ids}`);

export const getInvoiceofMatter = (id) =>
  API.get(`/api/invoice/matter/${id}?requestId=${uuidv1()}`);

export const getUnpaidInvoiceOfMatter = (id) =>
  API.get(`/api/invoice/matter/${id}/final-unpaid?requestId=${uuidv1()}`);

export const getInvoicePresentationOptions = (matterId, invoiceId) =>
  API.get("/api/invoice/presentation-options", { params: { matterId, invoiceId } });

export const previewMatterInvoice = (formData) =>
  API.post("/api/invoice/preview-print", {
    requestId: uuidv1(),
    data: { ...formData, serviceLineList: Array.isArray(formData.serviceLineList)
      ? formData.serviceLineList.map(normalizeInvoiceServiceLine) : formData.serviceLineList },
  });

export const getInvoiceById = (id) =>
  API.get(`/api/invoice/${id}?requestId=${uuidv1()}`);

export const addOrPreviewInvoice = (formData, preview) =>
  API.post(`/api/invoice?preview=${preview}`, {
    requestId: uuidv1(),
    data: { ...formData,
      serviceLineList: Array.isArray(formData.serviceLineList)
        ? formData.serviceLineList.map(normalizeInvoiceServiceLine) : formData.serviceLineList },
  });

export const addReceivedPayment = (formData) =>
  API.post(`/api/matter/payment`, {
    requestId: uuidv1(),
    data: formData,
  });

export const editOrPreviewInvoice = (formData, preview) =>
  API.put(`/api/invoice?preview=${preview}`, {
    requestId: uuidv1(),
    data: { ...formData,
      serviceLineList: Array.isArray(formData.serviceLineList)
        ? formData.serviceLineList.map(normalizeInvoiceServiceLine) : formData.serviceLineList },
  });

export const printMatterInvoice = (id) => API.get(`/api/invoice/${id}/print`);

export const linkMatterProperty = (formData) =>
  API.post(`/api/matter/property`, {
    requestId: uuidv1(),
    data: formData,
  });

export const unlinkMatterProp = (formData) =>
  API.delete(`/api/matter/property`, {
    data: {
      requestId: uuidv1(),
      data: formData,
    },
  });

export const uploadMatterAttach = (formData) =>
  API.post(`/api/matter/attachment?requestId=${uuidv1()}`, formData, config);
export const editMatterAttach = (formData) =>
  API.put(`/api/matter/attachment?requestId=${uuidv1()}`, formData, config);
export const downloadMatterAttach = (ids) =>
  API.get(`/api/matter/attachment?requestId=${uuidv1()}&attachmentIds=${ids}`, {
    responseType: "blob",
  });
export const deleteMatterAttach = (ids) =>
  API.delete(
    `/api/matter/attachment?requestId=${uuidv1()}&attachmentIds=${ids}`,
    config
  );

/**
 * Fetches chronological binder metadata and current export capabilities for a matter.
 *
 * @param {number|string} matterId Matter identifier.
 * @param {"ASC"|"DESC"} [sortOrder="DESC"] Oldest-first or newest-first sequence order.
 * @returns {Promise<import("axios").AxiosResponse>} Wrapped binder index response.
 */
export const fetchMatterBinderSequence = (matterId, sortOrder = "DESC") =>
  API.get(`/api/matter/${matterId}/binder/sequence?requestId=${uuidv1()}&sortOrder=${sortOrder}`);

/**
 * Requests one PDF containing the selected attachments in the submitted order.
 * Uses the shared authenticated client and returns a blob for both PDF and error responses.
 *
 * @param {number|string} matterId Matter owning the selected files.
 * @param {number[]} attachmentIds Distinct attachment IDs in desired binder order.
 * @param {import("axios").AxiosRequestConfig} [requestConfig={}] Optional cancellation and request settings.
 * @returns {Promise<import("axios").AxiosResponse<Blob>>} PDF blob response or rejected error response.
 */
export const exportMatterBinder = (matterId, attachmentIds, requestConfig = {}) =>
  API.post(`/api/matter/${matterId}/binder/export`, { attachmentIds }, {
    ...requestConfig,
    responseType: "blob",
  });

/** Fetches a temporary PDF conversion of one legacy DOC attachment for binder viewing. */
export const fetchAttachmentDocPdfPreview = (matterId, attachmentId, requestConfig = {}) =>
  API.get(`/api/matter/${matterId}/binder/attachments/${attachmentId}/preview`, {
    ...requestConfig,
    responseType: "blob",
  });

/**
 * Fetches an original attachment as a blob for the existing inline preview.
 *
 * @param {number|string} attachmentId Attachment identifier.
 * @param {import("axios").AxiosRequestConfig} [requestConfig] Optional request settings.
 * @returns {Promise<import("axios").AxiosResponse<Blob>>} Preview bytes and content headers.
 */
export const fetchAttachmentInlinePreview = (attachmentId, requestConfig) =>
  API.get(`/api/matter/attachment/${attachmentId}/preview?requestId=${uuidv1()}`, {
    ...requestConfig,
    responseType: "blob",
  });

/**
 * Retrieves the parsed headers and readable body used by the binder's email preview.
 *
 * @param {number|string} attachmentId Stored MSG attachment identifier.
 * @returns {Promise<import("axios").AxiosResponse>} Wrapped parsed email metadata.
 */
export const fetchAttachmentEmailContent = (attachmentId) =>
  API.get(`/api/matter/attachment/${attachmentId}/email-content?requestId=${uuidv1()}`);

export const updateMatterChecklist = (formData) =>
  API.put(`/api/matter/checklist`, {
    requestId: uuidv1(),
    data: formData,
  });

// Applies a single Workflow task action (status transition or due date edit)
// and persists it immediately. Responds with the refreshed tracker, including
// its new checksum.
export const updateMatterChecklistTaskAction = (formData) =>
  API.put(`/api/matter/checklist/task`, {
    requestId: uuidv1(),
    data: formData,
  });

// Contacts
/** Encodes contact filters so email addresses, phone prefixes and names retain their values. */
export const allContacts = (filterData = {}) => {
  const params = new URLSearchParams({
    requestId: uuidv1(),
    page: filterData.pageNo ?? 0,
    pageSize: filterData.pageSize ?? 25,
  });
  const criteria = {
    textField: filterData.textField,
    contactCode: filterData.contactCode,
    contactType: filterData.contactType?.toUpperCase(),
    role: filterData.role,
    firstName: filterData.firstName,
    organisation: filterData.organisation,
    lastName: filterData.lastName,
    emailAddress: filterData.emailAddress,
    telephoneNumber: filterData.telephoneNumber,
    sortOn: filterData.sortField,
    sortType: filterData.sortOrder?.toUpperCase(),
    excludeArchived: filterData.excludeArchived ? "true" : undefined,
    status: filterData.status,
  };
  Object.entries(criteria).forEach(([key, value]) => {
    if (value != null && String(value).trim() !== "") params.set(key, String(value).trim());
  });
  return API.get(`/api/contacts?${params.toString()}`);
};

export const fetchAllContactsWithoutFilter = () =>
  API.get(`/api/contacts?requestId=${uuidv1()}&textField=&type=`);

export const fetchAllContactsFromDb = (type = "") =>
  API.get(`/api/contacts/absolute?contactType=${type}&excludeArchived=true`);

export const getContactDetails = (id, type) =>
  API.get(`/api/contacts/${type}/${id}?requestId=${uuidv1()}`);

export const getContactRoles = () => API.get(`/api/contact-role`);

export const createContact = (formData) => API.post(`/api/contacts`, formData);

export const deleteContacts = (contactIds, contactTypes) =>
  API.delete(
    `/api/contacts/${contactIds}?requestId=${uuidv1()}&type=${contactTypes}`
  );
export const editContact = (formData) => API.put(`/api/contacts`, formData);

export const previewPersonMerge = (sourcePersonId, targetPersonId) =>
  API.post(`/api/contacts/person/merge/preview`, {
    requestId: uuidv1(),
    data: { sourcePersonId, targetPersonId },
  });

export const executePersonMerge = (payload) =>
  API.post(`/api/contacts/person/merge`, {
    requestId: uuidv1(),
    data: payload,
  });

export const getCustodyListOfContact = (id, type) =>
  API.get(`/api/contacts/${type}/${id}/custody-packet?requestId=${uuidv1()}`);
export const getMatterListOfContact = (id, type) =>
  API.get(`/api/contacts/${type}/${id}/matter?requestId=${uuidv1()}`);

export const getSafeCustodyOfContact = (id, type) =>
  API.get(
    `/api/safecustody/contact/${id}?requestId=${uuidv1()}&contactType=${type}`
  );

export const getContactAttachments = (id, type) =>
  API.get(
    `/api/contacts/attachment/${id}?requestId=${uuidv1()}&contactType=${type}`
  );

export const downloadContactAttachment = (ids) =>
  API.get(
    `/api/contacts/attachment?requestId=${uuidv1()}&attachmentIds=${ids}`,
    {
      responseType: "blob",
    }
  );

export const deleteContactAttachment = (ids) =>
  API.delete(
    `/api/contacts/attachment?requestId=${uuidv1()}&attachmentIds=${ids}`
  );

export const uploadContactAttachment = (formData) =>
  API.post(`/api/contacts/attachment`, formData, config);

export const editContactAttachment = (formData) =>
  API.put(`/api/contacts/attachment`, formData, config);

export const checkPersonExist = (formData) =>
  API.get(
    `/api/contacts/person?requestId=${uuidv1()}&firstName=${
      formData.firstName
    }&lastName=${formData.lastName}&emailAddress=${
      formData.emailId1
    }&passportNumber=${formData.passportNumber}`
  );

// Safecustody
export const allSafecustody = (filterData) =>
  API.get(
    `/api/safecustody?requestId=${uuidv1()}&status=${
      filterData.status === ""
      ? filterData.safeCustodyStatus
      : filterData.status
    }&page=${filterData.pageNo}&pageSize=${filterData.pageSize}&siteName=${
      filterData.siteName
    }&companyName=${filterData.companyName}&packetNumber=${
      filterData.packetNumber
    }&comments=${filterData.comment}&sortOn=${
      filterData.sortField
    }&sortType=${filterData.sortOrder.toUpperCase()}`
  );

export const createSafecustody = (formData) =>
  API.post(`/api/safecustody`, formData);

export const editSafecustody = (formData) =>
  API.put(`/api/safecustody`, formData);

export const validateSafecustody = (id) =>
  API.get(`/api/safecustody/validate/${id}?requestId=${uuidv1()}`);

export const deleteSafecustody = (formData) =>
  API.delete(
    `/api/safecustody`,
    {
      data: {
        requestId: uuidv1(),
        ...formData,
      },
    },
    formData
  );

export const uploadCustodyAttachment = (formData) =>
  API.post(`/api/safecustody/attachment`, formData, config);

export const editContentAttachment = (formData) =>
  API.put(`/api/safecustody/attachment`, formData, config);

export const linkContactToSafecustody = (formData) =>
  API.post(`/api/safecustody/contact`, formData);

export const unlinkContactToSafecustody = (formData) =>
  API.delete(`/api/safecustody/contact`, {
    data: {
      ...formData,
    },
  });

export const fetchLinkedContacts = (id) =>
  API.get(`/api/safecustody/${id}?requestId=${uuidv1()}`);

export const setPrimaryContactForCustody = (formData) =>
  API.put(`/api/safecustody/contact`, formData);

export const prepareReceiptForCustody = (formData) =>
  API.post(`/api/safecustody/receipt`, formData);

export const getPreparedReceipt = (id) =>
  API.get(`/api/safecustody/receipt/${id}?requestId=${uuidv1()}`);

export const downloadContentAttachment = (selectedContent) =>
  API.get(
    `/api/safecustody/attachment?requestId=${uuidv1()}&attachmentIds=${selectedContent}`,
    {
      responseType: "blob",
    }
  );

export const downloadReceipt = (id) =>
  API.get(`/api/safecustody/receipt/download/${id}?requestId=${uuidv1()}`, {
    responseType: "blob",
  });

export const deleteContentAttachment = (selectedContent) =>
  API.delete(
    `/api/safecustody/attachment?requestId=${uuidv1()}&attachmentIds=${selectedContent}`
  );

// Properties

export const fetchPropertyList = (filterData) =>
  API.get(
    `/api/property?requestId=${uuidv1()}&page=${filterData.pageNo}&pageSize=${
      filterData.pageSize
    }&titleReference=${filterData.titleReferences}&address=${
      filterData.address
    }&sortOn=${filterData.sortField}&sortType=${filterData.sortOrder}`
  );

export const addNewProperty = (formData) => API.post(`/api/property`, formData);

export const editPropertyDetails = (formData) =>
  API.put(`/api/property`, formData);

export const fetchPropertyById = (id) =>
  API.get(`/api/property/${id}?requestId=${uuidv1()}`);

export const deletePropertyFromList = (ids) =>
  API.delete(`/api/property/delete/${ids}?requestId=${uuidv1()}`);

export const deleteRegisteredLot = (id) =>
  API.delete(`/api/property/deletereglot/${id}?requestId=${uuidv1()}`);

export const deleteUnregisteredLot = (id) =>
  API.delete(`/api/property/deleteunreglot/${id}?requestId=${uuidv1()}`);

export const deletePropertyById = (id) =>
  API.delete(`/api/property/${id}?requestId=${uuidv1()}`);

export const checkPropertyLinkedToMatter = (ids) =>
  API.get(`/api/property/islinked/${ids}?requestId=${uuidv1()}`);

export const getMatterListOfProperty = (propertyId) =>
  API.get(`/api/property/linked-matters/${propertyId}?requestId=${uuidv1()}`);

// Document Section
export const getDocuments = (filterData) =>
  API.get(
    `/api/document?requestId=${uuidv1()}&page=${filterData.pageNo}&pageSize=${
      filterData.pageSize
    }`
  );

export const uploadDocumentAttach = (formData) =>
  API.post(`/api/document`, formData);

export const deleteDocAttach = (ids) =>
  API.delete(`/api/document?requestId=${uuidv1()}&documentIds=${ids}`);

export const downloadDocAttach = (ids) =>
  API.get(`/api/document/download?requestId=${uuidv1()}&documentIds=${ids}`, {
    responseType: "blob",
  });

export const getDocDetail = (id) =>
  API.get(`/api/document/${id}?requestId=${uuidv1()}`);

export const updateDocDetail = (formData) => API.put(`/api/document`, formData);

// Google Drive Section
export const getGoogleDriveFiles = (folderId = null) =>
  API.get(`/api/googledrive/files${folderId ? `?folderId=${encodeURIComponent(folderId)}` : ""}`);

export const uploadGoogleDriveFile = (formData) =>
  API.post(`/api/googledrive/upload`, formData);

export const downloadGoogleDriveFile = (fileId) =>
  API.get(`/api/googledrive/download/${fileId}`, { responseType: "blob" });

export const deleteGoogleDriveFile = (fileId) =>
  API.delete(`/api/googledrive/file/${fileId}`);

export const searchGoogleDriveFiles = (query) =>
  API.get(`/api/googledrive/search?query=${encodeURIComponent(query)}`);

export const createGoogleDriveFolder = (folderName, parentFolderId = null) =>
  API.post(
    `/api/googledrive/folder?folderName=${encodeURIComponent(folderName)}${parentFolderId ? `&parentFolderId=${encodeURIComponent(parentFolderId)}` : ""}`
  );

// Accounting

// Deposit Slips
export const getDepositList = (filters) =>
  API.get(
    `/api/bank-deposit-slip?requestId=${uuidv1()}&page=${
      filters.pageNo
    }&pageSize=${filters.pageSize}&createdDate=${
      filters.createdDate ? filters.createdDate : ""
    }&description=${filters.description || ""}&matterNumber=${
      filters.matterNumber || ""
    }&amount=${filters.amount || ""}&sortOn=${
      filters.sortOn ? filters.sortOn : ""
    }&sortType=${filters.sortType ? filters.sortType : ""}`
  );

export const addDepositSlip = (formData) =>
  API.post(`/api/bank-deposit-slip`, {
    requestId: uuidv1(),
    data: formData,
  });

export const editDepositSlip = (formData) =>
  API.put(`/api/bank-deposit-slip`, {
    requestId: uuidv1(),
    data: formData,
  });

export const deleteDepositSlipById = (id) =>
  API.delete(`/api/bank-deposit-slip/${id}?requestId=${uuidv1()}`);

export const printDepositSlip = (id) =>
  API.get(`/api/bank-deposit-slip/${id}/print`);



export const allPaymentList = (filters = {}) =>
  API.get(
    `/api/matter/payment?paymentNumber=${
      filters?.paymentNumber || ""
    }&paymentType=${filters?.paymentType || ""}&paymentDate=${
      filters?.createdOn || ""
    }&matterNumber=${filters?.matterNumber || ""}&createdBy=${
      filters?.createdBy || ""
    }&amount=${filters?.amount || ""}&status=${filters?.status || ""}&sortOn=${
      filters?.sortOn || "paymentDate"
    }&sortType=${filters?.sortType || "DESC"}&page=${filters?.pageNo || 0}&pageSize=${
      filters?.pageSize || 25
    }&requestId=${uuidv1()}`
  );

export const allDSPaymentList = (filters = {}) =>
  API.get(`/api/matter/payment/deposit-slip?requestId=${uuidv1()}`);

//Service Line 
export const getServiceLine = (filters = {}) => {
  const params = new URLSearchParams({
    requestId: uuidv1(),
    page: filters.pageNo ?? 0,
  });
  if (filters.pageSize != null) {
    params.append("pageSize", filters.pageSize);
  }
  if (filters.search) {
    params.append("search", filters.search);
  }
  return API.get(`/api/serviceline?${params.toString()}`);
};

export const addServiceLine = (formData) =>
  API.post(`/api/serviceline`, {
    requestId: uuidv1(),
    data: formData,
  });

export const editServiceDetails = (formData) =>
  API.put(`/api/serviceline`, {
    requestId: uuidv1(),
    data: formData,
  });

export const getServiceLineDetail = (id) =>
  API.get(`/api/serviceline/${id}?requestId=${uuidv1()}`);

export const deleteServiceLine = (id) =>
  API.delete(`/api/serviceline/${id}?requestId=${uuidv1()}`);

// Invoice List
export const getInvoiceList = (filters) =>
  API.get(
    `/api/invoice?invoiceNumber=${filters?.invoiceNumber || ""}&invoiceDate=${
      filters?.invoiceDate || ""
    }&invoiceDueDate=${filters?.invoiceDueDate || ""}&matterNumber=${
      filters?.matterNumber || ""
    }&createdBy=${filters?.createdBy || ""}&sortOn=${
      filters.sortOn || ""
    }&totalAmount=${
      filters.totalAmount || filters.totalAmount == 0 ? filters.totalAmount : ""
    }&sortType=${filters.sortType || ""}&page=${filters.pageNo || 0}&pageSize=${
      filters.pageSize || 25
    }&requestId=${uuidv1()}`
  );
export const deleteInvoiceById = (ids) =>
  API.delete(`/api/invoice?requestId=${uuidv1()}&invoiceIds=${ids}`);

// Invoice Templates
export const getInvoiceTemplate = () =>
  API.get(`/api/invoice/template?requestId=${uuidv1()}`);

export const createInvoiceTemplate = (formData) =>
  API.post(`/api/invoice/template`, {
    requestId: uuidv1(),
    data: formData,
  });

export const editInvoiceTemplate = (formData) =>
  API.put(`/api/invoice/template`, {
    requestId: uuidv1(),
    data: formData,
  });

export const deleteInvoiceTemplate = (id) =>
  API.delete(`/api/invoice/template/${id}?requestId=${uuidv1()}`);

export const getInvoiceDetail = (id) =>
  API.get(`/api/invoice/template/${id}?requestId=${uuidv1()}`);

// Xero Settings
export const getXeroSetting = () => API.get(`/api/xero/settings`);

export const updateXeroSetting = (formData) =>
  API.put(`/api/xero/settings`, {
    requestId: uuidv1(),
    data: formData,
  });

export const getEligibleInvoice = (filters = {}) =>
  API.get(
    `/api/xero/invoice?invoiceNumber=${filters?.invoiceNumber || ""}&matterNumber=${
      filters?.matterNumber || ""
    }&status=${filters?.status || ""}&invoiceDate=${
      filters?.invoiceDate || ""
    }&totalAmount=${filters?.totalAmount || ""}&page=${filters?.page || 0}&pageSize=${
      filters?.pageSize || 100
    }&sortOn=${filters?.sortOn || "invoiceNumber"}&sortType=${filters?.sortType || "DESC"}&requestId=${uuidv1()}`
  );

export const uploadInvoiceToXero = (formData) =>
  API.post(`/api/xero/invoice`, {
    requestId: uuidv1(),
    data: formData,
  });

// export const uploadInvoiceToXero = (ids) =>
//API.get(`api/xero/invoice/upload?invoiceIds=${ids}`);

export const getEligiblePayments = (filters = {}) =>
  API.get(
    `/api/xero/payment?paymentNumber=${filters?.paymentNumber || ""}&matterNumber=${
      filters?.matterNumber || ""
    }&paymentDate=${filters?.paymentDate || ""}&amount=${filters?.amount || ""}&paymentType=${
      filters?.paymentType || ""
    }&page=${filters?.page || 0}&pageSize=${filters?.pageSize || 100}&sortOn=${filters?.sortOn || "paymentDate"}&sortType=${filters?.sortType || "DESC"}&requestId=${uuidv1()}`
  );

export const uploadPaymentToXero = (formData) =>
  API.post(`/api/xero/payment`, {
    requestId: uuidv1(),
    data: formData,
  });

// export const uploadPaymentToXero = (ids) =>
//   API.post(`/api/xero/payment/upload?paymentIds=${ids}`);

// Payment Section
export const deletePaymentById = (ids) =>
  API.delete(`/api/matter/payment?requestId=${uuidv1()}&paymentIds=${ids}`);

// Admin Section

// Settings
export const fetchNumbering = () =>
  API.get(`/api/entityseries?requestId=${uuidv1()}`);

export const editNumbering = (formData) =>
  API.put(`/api/entityseries`, {
    requestId: uuidv1(),
    data: formData,
  });

// Manage Staff
export const allStaffMember = (filters = {}) =>
  API.get(
    `/api/staff?requestId=${uuidv1()}&userName=${
      filters.userName ?? ""
    }&firstName=${filters.firstName ?? ""}&lastName=${
      filters.lastName ?? ""
    }&emailId1=${filters.emailId1 ?? ""}&roleName=${
      filters.roleName ?? ""
    }&phoneNumber1=${filters.phoneNumber1 ?? ""}${
      filters.staffActive !== undefined && filters.staffActive !== null && filters.staffActive !== ""
        ? `&staffActive=${filters.staffActive}`
        : ""
    }&sortOn=${filters.sortOn ?? ""}&sortType=${filters.sortType ?? ""}`
  );

// Staff choices are fetched afresh so account/site and active-status changes are not cached.
export const allStaffMemberAndAccountInfoStaff = () =>
  API.get(`/api/staff/by-account-site?requestId=${uuidv1()}`);

export const editStaffDetails = (formData) =>
  API.put(`/api/staff`, {
    requestId: uuidv1(),
    data: formData,
  });

export const addStaff = (formData) =>
  API.post(`/api/staff`, {
    requestId: uuidv1(),
    data: formData,
  });

export const getMemberDetails = (id) => API.get(`/api/staff/${id}`);

export const getStaffNotLinked = () =>
  API.get(`/api/admin/staff/user?requestId=${uuidv1()}`);

export const uploadStaffAttach = (formData) =>
  API.post(`/api/staff/attachment?requestId=${uuidv1()}`, formData, config);

export const editStaffAttach = (formData) =>
  API.put(`/api/staff/attachment?requestId=${uuidv1()}`, formData, config);

export const deleteStaffAttach = (ids) =>
  API.delete(
    `/api/staff/attachment?requestId=${uuidv1()}&attachmentIds=${ids}`,
    config
  );

export const downloadStaffAttach = (ids) =>
  API.get(`/api/staff/attachment?requestId=${uuidv1()}&attachmentIds=${ids}`, {
    responseType: "blob",
  });

// Manage Roles
export const getRights = () =>
  API.get(`/api/application-rights?requestId=${uuidv1()}`);

export const getRoles = (filterData = initialFilters) =>
  API.get(
    `/api/application-role?requestId=${uuidv1()}&page=${
      filterData.pageNo
    }&pageSize=${filterData.pageSize}&roleName=${
      filterData.roleName ? filterData.roleName : ""
    }&description=${
      filterData.description ? filterData.description : ""
    }&sortOn=${filterData.sortOn}&sortType=${filterData.sortType}`
  );

export const particularRole = (id) =>
  API.get(`/api/application-role/${id}?requestId=${uuidv1()}`);

export const createRole = (formData) =>
  API.post(`/api/application-role`, {
    requestId: uuidv1(),
    data: formData,
  });

export const updateRole = (formData) =>
  API.put(`/api/application-role`, {
    requestId: uuidv1(),
    data: formData,
  });

export const deleteRole = (id) =>
  API.delete(`/api/application-role/${id}?requestId=${uuidv1()}`);

// Base Templates

export const getAllBaseTemplates = (filter = initialFilters) =>
  API.get(
    `/api/letterhead?requestId=${uuidv1()}&name=${
      filter.name
    }&uploadStartDate=${
      filter.uploadDate ? filter.uploadDate : ""
    }&uploadEndDate=${filter.uploadDate ? filter.uploadDate : ""}&uploadedBy=${
      filter.uploadedBy ? filter.uploadedBy : ""
    }&sortOn=${filter.sortOn}&sortType=${filter.sortType}&page=${
      filter.pageNo
    }&pageSize=${filter.pageSize}`
  );

export const deleteBaseTemplate = (ids) =>
  API.delete(`/api/letterhead?requestId=${uuidv1()}&templateIds=${ids}`);

export const downloadBaseTemplate = (id) =>
  API.get(`/api/letterhead/download?templateIds=${id}`, {
    responseType: "blob",
  });

export const uploadBaseTemplate = (formData) =>
  API.post(`/api/letterhead`, formData);

export const editBaseTemplate = (formData) =>
  API.put(`/api/letterhead`, formData);

// Manage Templates
export const getAllTemplates = (filter) =>
  API.get(
    `/api/precedents?requestId=${uuidv1()}&name=${filter.name}&documentType=${
      filter.documentType ?? ""
    }&type=${filter.type ?? ""}&uploadStartDate=${
      filter.uploadDate
    }&uploadEndDate=${filter.uploadDate}&uploadedBy=${
      filter.uploadedBy
    }&sortOn=${filter.sortOn}&sortType=${filter.sortType}&page=${
      filter.pageNo
    }&pageSize=${filter.pageSize}`
  );

export const downloadTemplate = (id) =>
  API.get(`/api/precedents/download?templateIds=${id}`, {
    responseType: "blob",
  });

export const deleteTemplate = (ids) =>
  API.delete(`/api/precedents?requestId=${uuidv1()}&templateIds=${ids}`);

export const uploadTemplate = (formData) =>
  API.post(`/api/precedents`, formData);

export const editTemplate = (formData) => API.put(`/api/precedents`, formData);

// Manage Users

// export const getAllUsers = (filterData) =>
//   API.get(
//     `/api/admin/user?requestId=${uuidv1()}&page=${filterData.pageNo}&pageSize=${
//       filterData.pageSize
//     }&firstName=${filterData.firstName}&lastName=${
//       filterData.lastName
//     }&userName=${filterData.userName}&sortOn=${filterData.sortOn}&sortType=${
//       filterData.sortType
//     }`
//   );

export const getAllUsers = (filterData) => {
  return API.get(
    `/api/admin/user?requestId=${uuidv1()}&page=${filterData.pageNo}&pageSize=${
      filterData.pageSize
    }&firstName=${filterData.firstName ? filterData.firstName : ""}&lastName=${
      filterData.lastName ? filterData.lastName : ""
    }&userName=${filterData.userName ? filterData.userName : ""}&locked=${
      filterData.locked === false ? false : filterData.locked
    }&sortOn=${filterData.sortOn ? filterData.sortOn : ""}&sortType=${
      filterData.sortType ? filterData.sortType : ""
    }`
  );
};
export const linkNewUser = (formData) =>
  API.post(`/api/admin/user`, {
    requestId: uuidv1(),
    data: formData,
  });

export const getUserDetail = (id) => API.get(`/api/user/${id}`);

export const userRoleDetails = (id) =>
  API.get(`api/admin/accountinfo/user/${id}?requestId=${uuidv1()}`);

export const updateUserInfo = (formData) =>
  API.put(`/api/admin/user`, {
    requestId: uuidv1(),
    data: formData,
  });

export const sendLogonInfo = (userIds) =>
  API.post(`/api/admin/user/send-logon-info`, {
    requestId: uuidv1(),
    data: { userIds },
  });

export const linkRoleToUser = (formData) =>
  API.post(`/api/admin/accountinfo`, {
    requestId: uuidv1(),
    data: formData,
  });

// Task List
export const addNewTask = (formData) =>
  API.post(`/api/checklist/task`, {
    requestId: uuidv1(),
    data: formData,
  });

export const editTask = (formData) =>
  API.put(`/api/checklist/task`, {
    requestId: uuidv1(),
    data: formData,
  });

export const getTaskList = () =>
  API.get(`/api/checklist/task?requestId=${uuidv1()}&title=&description=`);

export const deleteTask = (ids) =>
  API.delete(`/api/checklist/task?requestId=${uuidv1()}&taskIds=${ids}`);

// Check list template
export const addNewChecklist = (formData) =>
  API.post(`/api/checklist/template`, {
    requestId: uuidv1(),
    data: formData,
  });

// Link checklist to MatterType
export const linkCheckListToMatterDefault = (formData) =>
  API.post(`/api/admin/matter/checklist`, {
    requestId: uuidv1(),
    data: formData,
  });

//Update Link checklist to MatterType
export const updateLinkCheckListToMatterDefault = (formData) =>
  API.put(`/api/admin/matter/checklist`, {
    requestId: uuidv1(),
    data: formData,
  });

export const fetchMatterDefaultChecklist = () =>
  API.get(`/api/admin/matter/checklist?requestId=${uuidv1()}`);

export const editCheckList = (formData) =>
  API.put(`/api/checklist/template`, {
    requestId: uuidv1(),
    data: formData,
  });

export const getCheckList = () =>
  API.get(`/api/checklist/template?requestId=${uuidv1()}&name=&description=`);

// Pushes a checklist's current tasks out to the matters using it.
// scope: EXISTING_WORKFLOWS | ALL_LINKED_MATTERS
//
// One batch per call. The response carries totalMatters, nextOffset and
// complete, so the caller can show real progress and keep going until done.
export const syncCheckList = (templateId, scope, offset = 0, limit = 25) =>
  API.post(
    `/api/checklist/template/${templateId}/sync?scope=${scope}&offset=${offset}&limit=${limit}&requestId=${uuidv1()}`
  );

export const deleteCheckList = (ids) =>
  API.delete(
    `/api/checklist/template?requestId=${uuidv1()}&templateIds=${ids}`
  );

// Company Info
export const getCompanyInfo = () => API.get(`/api/companyinfo`);
export const updateCompanyInfo = (formData) =>
  API.put(`/api/companyinfo`, formData);

export const getCompanyMatterColors = () =>
  API.get(`/api/companyinfo/matter-colors?requestId=${uuidv1()}`);

export const updateCompanyMatterColors = (colorList) =>
  API.put(`/api/companyinfo/matter-colors?requestId=${uuidv1()}`, {
    requestId: uuidv1(),
    data: colorList,
  });

// Site info

export const getSiteInfo = () => API.get(`/api/siteinfo?requestId=${uuidv1()}`);
export const getSiteById = (id) =>
  API.get(`/api/siteinfo/${id}?requestId=${uuidv1()}`);

export const createNewSite = (formData) => API.post(`/api/siteinfo`, formData);

export const getBankAccountList = (filter) =>
  API.get(
    `/api/siteinfo/bankaccount?requestId=${uuidv1()}&sortOn=${
      filter.sortOn
    }&sortType=${filter.sortType}`
  );

export const getBankAccountDetails = (id) =>
  API.get(`/api/siteinfo/bankaccount/${id}?requestId=${uuidv1()}`);

export const updateSiteInfo = (formData) => API.put(`/api/siteinfo`, formData);

export const addNewDisclaimer = (formData) =>
  API.post(`/api/siteinfo/disclaimer`, {
    requestId: uuidv1(),
    data: formData,
  });

export const editDisclaimer = (formData) =>
  API.put(`/api/siteinfo/disclaimer`, {
    requestId: uuidv1(),
    data: formData,
  });

export const deleteDisclaimer = (ids) =>
  API.delete(
    `/api/siteinfo/disclaimer?requestId=${uuidv1()}&disclaimerIds=${ids}`
  );

export const addNewBank = (formData) =>
  API.post(`/api/siteinfo/bankaccount`, {
    requestId: uuidv1(),
    data: formData,
  });

export const editbankInfo = (formData) =>
  API.put(`/api/siteinfo/bankaccount`, {
    requestId: uuidv1(),
    data: formData,
  });

export const deleteBankAccount = (ids) =>
  API.delete(
    `/api/siteinfo/bankaccount?requestId=${uuidv1()}&accountIds=${ids}`
  );

export const addNewAddress = (formData) =>
  API.post(`/api/siteinfo/address`, {
    requestId: uuidv1(),
    data: formData,
  });

export const editAddressInfo = (formData) =>
  API.put(`/api/siteinfo/address`, {
    requestId: uuidv1(),
    data: formData,
  });

export const deleteAddress = (ids) =>
  API.delete(`/api/siteinfo/address?requestId=${uuidv1()}&addressIds=${ids}`);

export const checkContactsLinked = (contactIds, contactTypes) =>
  API.get(
    `/api/contacts/isLinked/${contactIds}?type=${contactTypes}&requestId=${uuidv1()}`
  );

// Storage Type - matches /api/user/storage controller
export const getStorageTypeApi = (params) =>
  API.get(`/api/storage?requestId=${uuidv1()}`, { params });

// Fetch existing storage provider configuration
export const fetchStorageConfigApi = () =>
  API.get(`/api/storage/config?requestId=${uuidv1()}`);

// Save storage provider configuration (tenant/client ids, folder, category, etc.)
export const saveStorageConfigApi = (config) =>
  API.post(`/api/storage/config`, {
    requestId: uuidv1(),
    data: config,
  });

// Notifications ------------------------------------------------------------

// Every date column in the database, discovered from INFORMATION_SCHEMA.
export const fetchNotificationDateFields = () =>
  API.get(`/api/notification/date-fields?requestId=${uuidv1()}`);

export const fetchNotificationDefinitions = () =>
  API.get(`/api/notification/definition?requestId=${uuidv1()}`);

export const addNotificationDefinition = (formData) =>
  API.post(`/api/notification/definition`, {
    requestId: uuidv1(),
    data: formData,
  });

export const updateNotificationDefinition = (formData) =>
  API.put(`/api/notification/definition`, {
    requestId: uuidv1(),
    data: formData,
  });

export const deleteNotificationDefinition = (definitionId) =>
  API.delete(
    `/api/notification/definition/${definitionId}?requestId=${uuidv1()}`
  );

// Header bell feed.
export const fetchNotifications = () =>
  API.get(`/api/notification?requestId=${uuidv1()}`);

export const markNotificationRead = (notificationId) =>
  API.put(`/api/notification/${notificationId}/read?requestId=${uuidv1()}`);

export const markAllNotificationsRead = () =>
  API.put(`/api/notification/read-all?requestId=${uuidv1()}`);

// Soft delete - the row is kept so the generator does not re-raise the alert.
export const dismissNotification = (notificationId) =>
  API.delete(`/api/notification/${notificationId}?requestId=${uuidv1()}`);

// Runs the generator on demand rather than waiting for the scheduled job.
export const generateNotifications = () =>
  API.post(`/api/notification/generate?requestId=${uuidv1()}`);

// Workflow task groups -----------------------------------------------------

export const fetchChecklistTaskGroups = () =>
  API.get(`/api/checklist/task-group?requestId=${uuidv1()}`);

// Multipart so the icon can travel with the group; a request cannot carry both
// a JSON body and a file, so the group goes as a "data" part.
export const saveChecklistTaskGroup = (groupData, iconFile) => {
  const formData = new FormData();

  formData.append(
    "data",
    new Blob([JSON.stringify(groupData)], { type: "application/json" })
  );

  if (iconFile) {
    formData.append("icon", iconFile);
  }

  return API.post(
    `/api/checklist/task-group?requestId=${uuidv1()}`,
    formData,
    config
  );
};

export const deleteChecklistTaskGroup = (groupId) =>
  API.delete(`/api/checklist/task-group/${groupId}?requestId=${uuidv1()}`);

// User sessions ------------------------------------------------------------

export const fetchActiveSessions = () =>
  API.get(`/api/session/active?requestId=${uuidv1()}`);

export const fetchSessionHistory = (limit = 200) =>
  API.get(`/api/session/history?limit=${limit}&requestId=${uuidv1()}`);

// Ends every open session in the company except the caller's. The server checks
// the LogoffAllUsers right as well as the UI hiding the button, so calling this
// without it comes back unsuccessful rather than acting.
export const forceLogoutAllUsers = () =>
  API.post(`/api/session/force-logout?requestId=${uuidv1()}`);

// Both sit under /api/auth so they work without a valid token - a timeout is
// by definition reported once the token has already expired.
export const recordSessionLogout = (sessionToken) =>
  API.post(`/api/auth/session/logout?sessionToken=${encodeURIComponent(sessionToken)}`);

export const recordSessionTimeout = (sessionToken) =>
  API.post(`/api/auth/session/timeout?sessionToken=${encodeURIComponent(sessionToken)}`);

// Global search -----------------------------------------------------------

// limit is per section: the header dropdown asks for a few, the results page
// for more.
export const globalSearch = (term, limit = 5) =>
  API.get(
    `/api/search?q=${encodeURIComponent(term)}&limit=${limit}&requestId=${uuidv1()}`
  );

// Task group comments, per matter -----------------------------------------

export const fetchTaskGroupComments = (trackerId, taskGroupId) =>
  API.get(
    `/api/matter/checklist/${trackerId}/group/${taskGroupId}/comment?requestId=${uuidv1()}`
  );

// Responds with the refreshed history, not just the new comment.
export const addTaskGroupComment = (formData) =>
  API.post(`/api/matter/checklist/group/comment`, {
    requestId: uuidv1(),
    data: formData,
  });

// Task-specific comments, per matter task instance ------------------------

export const fetchTaskComments = (trackerId, taskId, options = {}) =>
  API.get(
    `/api/matter/checklist/${trackerId}/task/${taskId}/comment?requestId=${uuidv1()}`,
    options
  );

export const addTaskComment = (trackerId, taskId, comment) =>
  API.post(`/api/matter/checklist/${trackerId}/task/${taskId}/comment`, {
    requestId: uuidv1(),
    data: { comment },
  });

// Feedback (post-migration review)
// The respondent is taken from the JWT on the server, so nothing here sends a
// username - and nothing here could change whose name a response carries.
export const fetchFeedbackForm = () =>
  API.get(`/api/feedback/form?requestId=${uuidv1()}`);

export const submitFeedback = (formData) =>
  API.post(`/api/feedback`, {
    requestId: uuidv1(),
    data: formData,
  });

export const fetchAllFeedback = () =>
  API.get(`/api/feedback?requestId=${uuidv1()}`);

export const fetchFeedbackSummary = () =>
  API.get(`/api/feedback/summary?requestId=${uuidv1()}`);

// Conflict Check
export const checkContactConflict = (name) =>
  API.get(
    `/api/conflict-check/contacts?requestId=${uuidv1()}&name=${encodeURIComponent(
      name
    )}`
  );

export const getMatterConflictReport = (matterId) =>
  API.get(`/api/conflict-check/matter/${matterId}?requestId=${uuidv1()}`);

export const signOffMatterConflictReport = (matterId, data) =>
  API.post(`/api/conflict-check/matter/${matterId}/sign-off?requestId=${uuidv1()}`, data);

// Reports (Task 5)
export const postMattersOpenedReport = (filterData, requestConfig) =>
  API.post(`/api/reports/matters-opened?requestId=${uuidv1()}`, filterData, requestConfig);

export const postExportMattersOpenedCsv = (filterData) =>
  API.post(`/api/reports/matters-opened/export-csv?requestId=${uuidv1()}`, filterData, {
    responseType: "blob",
  });

export const postSettlementsDueReport = (filterData, requestConfig) =>
  API.post(`/api/reports/settlements-due?requestId=${uuidv1()}`, filterData, requestConfig);

export const postExportSettlementsDueCsv = (filterData) =>
  API.post(`/api/reports/settlements-due/export-csv?requestId=${uuidv1()}`, filterData, {
    responseType: "blob",
  });

export const postFeesBilledReport = (filterData, requestConfig) =>
  API.post(`/api/reports/fees-billed?requestId=${uuidv1()}`, filterData, requestConfig);

export const postExportFeesBilledCsv = (filterData) =>
  API.post(`/api/reports/fees-billed/export-csv?requestId=${uuidv1()}`, filterData, {
    responseType: "blob",
  });

export const postOutstandingInvoicesReport = (filterData, requestConfig) =>
  API.post(`/api/reports/outstanding-invoices?requestId=${uuidv1()}`, filterData, requestConfig);

export const postExportOutstandingInvoicesCsv = (filterData) =>
  API.post(`/api/reports/outstanding-invoices/export-csv?requestId=${uuidv1()}`, filterData, {
    responseType: "blob",
  });

// Settlement Figures: one versioned worksheet per matter, calculated authoritatively by the backend.
export const fetchSettlementSheet = (matterId, requestConfig = {}) =>
  API.get(`/api/matter/${matterId}/settlement-sheet`, requestConfig);
export const saveSettlementSheet = (matterId, sheet) =>
  API.put(`/api/matter/${matterId}/settlement-sheet`, sheet);

// Settlement PDFs use the persisted worksheet version; revision downloads retain prior file copies.
export const downloadSettlementPdf = (matterId, version) =>
  API.get(`/api/matter/${matterId}/settlement-sheet/pdf`, { params: { version }, responseType: "blob" });
export const previewSettlementPdf = (matterId, sheet) =>
  API.post(`/api/matter/${matterId}/settlement-sheet/pdf-preview`, sheet, { responseType: "blob" });
export const saveSettlementPdf = (matterId, version) =>
  API.post(`/api/matter/${matterId}/settlement-sheet/pdf-attachment`, null, { params: { version } });
export const fetchSettlementPdfRevisions = (matterId) => API.get(`/api/matter/${matterId}/settlement-sheet/pdf-revisions`);
export const downloadSettlementPdfRevision = (matterId, revision) =>
  API.get(`/api/matter/${matterId}/settlement-sheet/pdf-revisions/${revision}/download`, { responseType: "blob" });

// Active site's GST setting. Saves include the displayed site ID to guard against a site switch.
export const fetchGstSettings = (requestConfig = {}) => API.get("/api/settings/gst", requestConfig);
export const saveGstSettings = (settings) => API.put("/api/settings/gst", settings);

// Server-supported named office timezones; selections retain daylight-saving rules.
export const fetchSiteTimezones = () => API.get("/api/site-timezones");
