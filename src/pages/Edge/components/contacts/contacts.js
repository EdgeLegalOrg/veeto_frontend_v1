import React, { useEffect, useRef, useState, Fragment } from "react";
import { useLocation } from "react-router-dom";
import { useSelector, useDispatch } from "react-redux";
import { OverlayTrigger, Tooltip } from "react-bootstrap";
import {
  Card,
  CardBody,
  CardHeader,
  Container,
  Button,
  Badge,
  Table,
  Modal,
  ModalHeader,
  ModalBody,
  Input,
} from "reactstrap";
import upArrow from "../../images/upArrow.svg";
import downArrow from "../../images/downArrow.svg";
import downArrowColoured from "../../images/downArrowColoured.svg";
import upArrowColoured from "../../images/upArrowColoured.svg";
import ContactStripe from "../topStripes/ContactStripe";
import LoadingPage from "../../utils/LoadingPage";
import { MdFilterAltOff, MdSearch } from "react-icons/md";
import { AiOutlineClose } from "react-icons/ai";
import Pagination from "../Pagination";
import SingleContact from "./SingleContact";
import { allContacts, deleteContacts, checkContactsLinked } from "../../apis";
import "../../stylesheets/contacts.css";
import { convertSubstring } from "../../utils/utilFunc";
import BreadCrumb from "../../../../Components/Common/BreadCrumb";
import { toast } from "react-toastify";
// Actions
import { resetCurrentRouterState } from "../../../../slices/thunks.js";

const filterFields = {
  status: "ACTIVE",
  contactCode: "",
  firstName: "",
  lastName: "",
  organisation: "",
  contactType: "",
  role: "",
  emailAddress: "",
  telephoneNumber: "",
};

/** Displays the first populated contact value, using a dash for missing or blank data. */
const contactDisplayValue = (...values) =>
  values.find((value) => typeof value === "string" && value.trim())?.trim() || "-";

const ConfirmationPopup = (props) => {
  const { ids, types, closeForm, setBoolVal, setAllInitial } = props;
  const contactIds = ids.join(",");
  const contactTypes = types.join(",");
  const [enableButton, setEnableButton] = useState(true);

  const handleDeleteContact = () => {
    setEnableButton(false);
    deleteContacts(contactIds, contactTypes)
      .then((res) => {
        setBoolVal(false);
        closeForm();
        setAllInitial();
        setEnableButton(true);
      })
      .catch((err) => {
        console.error(err);
        setEnableButton(true);
      });
  };

  return (
    <div className="">
      <div>
        <div className="p-4">
          <p>Are you sure you want to delete the record?</p>
        </div>
        <div className="d-flex align-items-center justify-content-end p-2 border-top">
          <Button
            className="mx-1"
            color="danger"
            onClick={closeForm}
            disabled={!enableButton}
            type="button"
          >
            No
          </Button>
          <Button
            className="mx-1"
            color="success"
            onClick={handleDeleteContact}
            disabled={!enableButton}
            type="button"
          >
            Yes
          </Button>
        </div>
      </div>
    </div>
  );
};

function Contacts(props) {
  document.title = "Contacts | Veeto";
  const dispatch = useDispatch();
  // Named routerLocation to avoid shadowing props.location, which this
  // component already reads for its aboutProps handoff.
  const routerLocation = useLocation();
  const { currentRouterState, navigationEditForm } = useSelector(
    (state) => state.Layout
  );

  const contactDetails = props?.location?.aboutProps
    ? props?.location?.aboutProps
    : null;

  const source = props?.location?.source ? props?.location?.source : null;
  const listRequestRef = useRef(0);
  useEffect(() => () => { listRequestRef.current++; }, []);
  const [contactLists, setContactLists] = useState([]);
  const [filteredData, setFilteredData] = useState([]);
  const [filterInput, setFilterInput] = useState(filterFields);
  const [sortOrder, setSortOrder] = useState("");
  const [sortField, setSortField] = useState("");
  const [selectedContactType, setSelectedContactType] = useState([]);
  const [selectedContactId, setSelectedContactId] = useState([]);
  const [selectedContactInd, setSelectedContactInd] = useState([]);
  const [boolVal, setBoolVal] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [confirmScreen, setConfirmScreen] = useState(false);
  const [labelSort, setLabelSort] = useState("");
  const [pageNo, setPageNo] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [allContactList, setAllContactList] = useState([]);
  const [personList, setPersonList] = useState([]);
  const [companyList, setCompanyList] = useState([]);
  const [selectedContact, setSelectedContact] = useState(contactDetails);

  const filterPersons = (data) => {
    const persons = data.filter((contact) => contact.contactType === "PERSON");
    setPersonList(persons);
  };

  const handleClearFilter = () => {
    setFilterInput(filterFields);
    setPageNo(0);
    fetchContactListByPage(0, filterFields);
  };

  const filterCompany = (data) => {
    const companies = data.filter(
      (contact) => contact.contactType === "ORGANISATION"
    );
    setCompanyList(companies);
  };

  useEffect(() => {
    if (navigationEditForm.isEditMode) {
      setSelectedContact(navigationEditForm.currentFormValue);
    }
  }, [navigationEditForm]);

  /**
   * Deep link support for /Contacts?contactId=123&contactType=PERSON, used by
   * the global search results.
   *
   * SingleContact only reads contactId and contactType off the contact it is
   * given and fetches the record itself, so there is nothing to look up here -
   * which also means this works for a contact on any page of the list.
   */
  useEffect(() => {
    const params = new URLSearchParams(routerLocation.search);
    const contactId = params.get("contactId");
    const contactType = params.get("contactType");

    if (!contactId || isNaN(Number(contactId)) || !contactType) {
      return;
    }

    setSelectedContact({
      contactId: Number(contactId),
      contactType: contactType.toUpperCase(),
    });
  }, [routerLocation.search]);

  useEffect(() => {
    if (currentRouterState) {
      if (routerLocation.pathname === "/Contacts") {
        setSelectedContact(contactDetails);
        setFilterInput(filterFields);
        setPageNo(0);
        setSortOrder("");
        setSortField("");
        setLabelSort("");
        setSelectedContactType([]);
        setSelectedContactId([]);
        setSelectedContactInd([]);
        fetchContactListByPage(0, filterFields);
      }
      dispatch(resetCurrentRouterState());
    }
  }, [currentRouterState, routerLocation.pathname]);

  useEffect(() => {
    if (!boolVal) loadContactPage();
  }, [boolVal]);

  // Apply all filters before pagination and update counts from the same response.
  // Ignore an earlier request if the user changes the archive filter or search.
  const loadContactPage = async ({ page = pageNo, size = pageSize, filters = filterInput,
    field = sortField, order = sortOrder } = {}) => {
    const request = ++listRequestRef.current;
    setIsLoading(true);
    handleSetInitial();
    try {
      const { data } = await allContacts({ ...filters, pageNo: page, pageSize: size,
        sortField: field, sortOrder: order.toUpperCase() });
      if (request !== listRequestRef.current) return;
      if (!data?.success) throw new Error("Unable to load contacts.");
      const pagination = data.metadata.page;
      const lastPage = Math.max(0, pagination.totalPages - 1);
      if (page > lastPage) {
        await loadContactPage({ page: lastPage, size, filters, field, order });
        return;
      }
      const contacts = data.data.contactLists;
      filterCompany(contacts);
      filterPersons(contacts);
      setContactLists(contacts);
      setAllContactList(contacts);
      setFilteredData(contacts);
      setPageNo(page);
      setTotalPages(pagination.totalPages);
      setTotalRecords(pagination.totalRecords);
      setBoolVal(true);
    } catch (error) {
      if (request !== listRequestRef.current) return;
      setContactLists([]);
      setFilteredData([]);
      setTotalPages(0);
      setTotalRecords(0);
      toast.error("Unable to load contacts. Please try again.");
    } finally {
      if (request === listRequestRef.current) setIsLoading(false);
    }
  };

  const filterData = (obj) => {
    const newData = contactLists.filter(
      (data) =>
        data["contactCode"]
          .toLowerCase()
          .includes(obj["contactCode"].toLowerCase()) &&
        data["firstName"]
          .toLowerCase()
          .includes(obj["firstName"].toLowerCase()) &&
        data["lastName"]
          .toLowerCase()
          .includes(obj["lastName"].toLowerCase()) &&
        data["companyName"]
          .toLowerCase()
          .includes(obj["companyName"].toLowerCase()) &&
        (data["role"]
          ? data["role"].toLowerCase().includes(obj["role"].toLowerCase())
          : true) &&
        (data["emailAddress"]
          ? data["emailAddress"]
              .toLowerCase()
              .includes(obj["emailAddress"].toLowerCase())
          : true) &&
        (data["telephoneNumber"]
          ? data["telephoneNumber"]
              .toLowerCase()
              .includes(obj["telephoneNumber"].toLowerCase())
          : true)
    );
    setFilteredData(newData);
  };

  const handleFilter = (e) => {
    const { name, value } = e.target;
    const nextFilters = { ...filterInput, [name]: value };
    setFilterInput(nextFilters);
    if (name === "contactType" || name === "status") {
      setPageNo(0);
      fetchContactListByPage(0, nextFilters);
    }
  };

  const fetchContactListByPage = (num, filters = filterInput) => loadContactPage({ page: num, filters });

  const fetchContactListBySort = (field, order) => loadContactPage({ field, order });

  const handleOpenSelectedContact = (contact) => {
    setSelectedContact(contact);
  };

  const handleSortByLabel = (field) => {
    if (labelSort !== field) {
      setLabelSort(field);
      setSortOrder("asc");
      setSortField(field);
      fetchContactListBySort(field, "ASC");
    } else {
      setLabelSort("");
      setSortOrder("desc");
      setSortField(field);
      fetchContactListBySort(field, "DESC");
    }
  };

  const handleSelectContact = (data, index) => {
    const selectedIndex = selectedContactInd.indexOf(index);
    let newSelectedId = [];
    let newSelectedContactType = [];
    let newSelectedInd = [];

    if (selectedIndex === -1) {
      newSelectedInd = newSelectedInd.concat(selectedContactInd, index);
      newSelectedId = newSelectedId.concat(selectedContactId, data.contactId);
      newSelectedContactType = newSelectedContactType.concat(
        selectedContactType,
        data.contactType
      );
    } else if (selectedIndex === 0) {
      newSelectedInd = newSelectedInd.concat(selectedContactInd.slice(1));
      newSelectedId = newSelectedId.concat(selectedContactId.slice(1));
      newSelectedContactType = newSelectedContactType.concat(
        selectedContactType.slice(1)
      );
    } else if (selectedIndex === selectedContactId?.length - 1) {
      newSelectedInd = newSelectedInd.concat(selectedContactInd.slice(0, -1));
      newSelectedId = newSelectedId.concat(selectedContactId.slice(0, -1));
      newSelectedContactType = newSelectedContactType.concat(
        selectedContactType.slice(0, -1)
      );
    } else if (selectedIndex > 0) {
      newSelectedInd = newSelectedInd.concat(
        selectedContactInd.slice(0, selectedIndex),
        selectedContactInd.slice(selectedIndex + 1)
      );
      newSelectedId = newSelectedId.concat(
        selectedContactId.slice(0, selectedIndex),
        selectedContactId.slice(selectedIndex + 1)
      );
      newSelectedContactType = newSelectedContactType.concat(
        selectedContactType.slice(0, selectedIndex),
        selectedContactType.slice(selectedIndex + 1)
      );
    }
    setSelectedContactInd(newSelectedInd);
    setSelectedContactId(newSelectedId);
    setSelectedContactType(newSelectedContactType);
  };

  const handleSelectAllContact = (event) => {
    if (event.target.checked) {
      const newSelectedInd = filteredData?.map((row, index) => index);
      const newSelectedId = filteredData?.map((row) => row.contactId);
      const newSelectedContactType = filteredData?.map(
        (row) => row.contactType
      );
      setSelectedContactInd(newSelectedInd);
      setSelectedContactId(newSelectedId);
      setSelectedContactType(newSelectedContactType);
      return;
    }
    setSelectedContactInd([]);
    setSelectedContactId([]);
    setSelectedContactType([]);
  };

  const isContactSelected = (ind) => selectedContactInd.indexOf(ind) !== -1;

  const handleDeleteSeletedContact = () => {
    if (selectedContactInd?.length === 0) {
      toast.warning(
        "One or more contacts need to be selected before you can Delete contacts",
      );
      return;
    }

    setIsLoading(true);

    checkContactsLinked(selectedContactId, selectedContactType)
      .then((res) => {
        if (res?.data?.success) {
          const isLinked = res.data.data;

          if (isLinked) {
            toast.warning("The selected contact(s) are linked to matters and cannot be deleted.");
          } else {
            setConfirmScreen(true);
          }
        } else {
          toast.error("Unable to verify linked contacts.");
        }
      })
      .catch((err) => {
        console.error(err);
        toast.error("Server error while checking linked contacts.");
      })
      .finally(() => {
        setIsLoading(false);
      });
  };

  const handleSetInitial = () => {
    setSelectedContactInd([]);
    setSelectedContactId([]);
    setSelectedContactType([]);
  };

  const changeNumberOfRows = (e) => {
    const size = Number(e.target.value);
    setPageSize(size);
    const lastPage = Math.max(0, Math.ceil(totalRecords / size) - 1);
    loadContactPage({ page: Math.min(pageNo, lastPage), size });
  };

  const handleNextPage = () => loadContactPage({ page: pageNo + 1 });

  const handlePreviousPage = () => loadContactPage({ page: Math.max(0, pageNo - 1) });

  const handleJumpToPage = (num) => loadContactPage({ page: Math.max(0, num - 1) });

  const handleFilterSubmit = () => {
    setPageNo(0);
    fetchContactListByPage(0);
  };

  return (
    <Fragment>
      <div className="page-content">
        <Container fluid>
          <BreadCrumb title="Contacts" pageTitle="Contacts" />
          <Card>
            {!selectedContact || Object.keys(selectedContact) === 0 ? (
              <>
                <CardHeader className="border-0">
                  <ContactStripe
                    handleDelete={handleDeleteSeletedContact}
                    changeBool={setBoolVal}
                    personList={personList}
                    companyList={companyList}
                  />
                </CardHeader>
                <div className="">
                  <Table responsive={true} striped={true} hover={true}>
                    <thead className="table-light">
                      <tr>
                        <th>
                          <Input
                            type="checkbox"
                            onChange={handleSelectAllContact}
                            checked={
                              filteredData?.length > 0 &&
                              selectedContactInd?.length ===
                                filteredData?.length
                            }
                          />
                        </th>
                        <th>
                          <label
                            onClick={() => handleSortByLabel("firstName")}
                            className="d-flex"
                          >
                            First Name
                            <div className="associatedContacts-label-btn">
                              {sortOrder === "asc" &&
                              sortField === "firstName" ? (
                                <img
                                  src={upArrowColoured}
                                  alt="asc"
                                  className="label-btn-img-1"
                                />
                              ) : (
                                <img
                                  src={upArrow}
                                  alt="asc"
                                  className="label-btn-img-1"
                                />
                              )}
                              {sortOrder === "desc" &&
                              sortField === "firstName" ? (
                                <img
                                  src={downArrowColoured}
                                  alt="desc"
                                  className="label-btn-img-2"
                                />
                              ) : (
                                <img
                                  src={downArrow}
                                  alt="desc"
                                  className="label-btn-img-2"
                                />
                              )}
                            </div>
                          </label>
                          <Input
                            type="text"
                            name="firstName"
                            placeholder="First Name"
                            value={filterInput.firstName}
                            onChange={handleFilter}
                            onKeyDown={(e) =>
                              e.key === "Enter" && handleFilterSubmit()
                            }
                          />
                        </th>
                        <th>
                          <label
                            className="d-flex"
                            onClick={() => handleSortByLabel("lastName")}
                          >
                            Last Name
                            <div className="associatedContacts-label-btn">
                              {sortOrder === "asc" &&
                              sortField === "lastName" ? (
                                <img
                                  src={upArrowColoured}
                                  alt="asc"
                                  className="label-btn-img-1"
                                />
                              ) : (
                                <img
                                  src={upArrow}
                                  alt="asc"
                                  className="label-btn-img-1"
                                />
                              )}
                              {sortOrder === "desc" &&
                              sortField === "lastName" ? (
                                <img
                                  src={downArrowColoured}
                                  alt="desc"
                                  className="label-btn-img-2"
                                />
                              ) : (
                                <img
                                  src={downArrow}
                                  alt="desc"
                                  className="label-btn-img-2"
                                />
                              )}
                            </div>
                          </label>
                          <Input
                            type="text"
                            placeholder="Last Name"
                            name="lastName"
                            onChange={handleFilter}
                            value={filterInput.lastName}
                            onKeyDown={(e) =>
                              e.key === "Enter" && handleFilterSubmit()
                            }
                          />
                        </th>
                        <th>
                          <label
                            className="d-flex"
                            onClick={() => handleSortByLabel("organisation")}
                          >
                            Company
                            <div className="associatedContacts-label-btn">
                              {sortOrder === "asc" &&
                              sortField === "organisation" ? (
                                <img
                                  src={upArrowColoured}
                                  alt="asc"
                                  className="label-btn-img-1"
                                />
                              ) : (
                                <img
                                  src={upArrow}
                                  alt="asc"
                                  className="label-btn-img-1"
                                />
                              )}
                              {sortOrder === "desc" &&
                              sortField === "organisation" ? (
                                <img
                                  src={downArrowColoured}
                                  alt="desc"
                                  className="label-btn-img-2"
                                />
                              ) : (
                                <img
                                  src={downArrow}
                                  alt="desc"
                                  className="label-btn-img-2"
                                />
                              )}
                            </div>
                          </label>
                          <Input
                            type="text"
                            name="organisation"
                            placeholder="Organisation"
                            onChange={handleFilter}
                            value={filterInput.organisation}
                            onKeyDown={(e) =>
                              e.key === "Enter" && handleFilterSubmit()
                            }
                          />
                        </th>
                        <th>
                          <label
                            className="d-flex"
                            onClick={() => handleSortByLabel("role")}
                          >
                            Role
                            <div className="associatedContacts-label-btn">
                              {sortOrder === "asc" && sortField === "role" ? (
                                <img
                                  src={upArrowColoured}
                                  alt="asc"
                                  className="label-btn-img-1"
                                />
                              ) : (
                                <img
                                  src={upArrow}
                                  alt="asc"
                                  className="label-btn-img-1"
                                />
                              )}
                              {sortOrder === "desc" && sortField === "role" ? (
                                <img
                                  src={downArrowColoured}
                                  alt="desc"
                                  className="label-btn-img-2"
                                />
                              ) : (
                                <img
                                  src={downArrow}
                                  alt="desc"
                                  className="label-btn-img-2"
                                />
                              )}
                            </div>
                          </label>
                          <Input
                            type="text"
                            name="role"
                            placeholder="Role"
                            onChange={handleFilter}
                            value={filterInput.role}
                            onKeyDown={(e) =>
                              e.key === "Enter" && handleFilterSubmit()
                            }
                          />
                        </th>
                        <th>
                          <label
                            className="d-flex"
                            onClick={() => handleSortByLabel("contactType")}
                          >
                            Contact Type
                            <div className="associatedContacts-label-btn">
                              {sortOrder === "asc" &&
                              sortField === "contactType" ? (
                                <img
                                  src={upArrowColoured}
                                  alt="asc"
                                  className="label-btn-img-1"
                                />
                              ) : (
                                <img
                                  src={upArrow}
                                  alt="asc"
                                  className="label-btn-img-1"
                                />
                              )}
                              {sortOrder === "desc" &&
                              sortField === "contactType" ? (
                                <img
                                  src={downArrowColoured}
                                  alt="desc"
                                  className="label-btn-img-2"
                                />
                              ) : (
                                <img
                                  src={downArrow}
                                  alt="desc"
                                  className="label-btn-img-2"
                                />
                              )}
                            </div>
                          </label>
                          <Input
                            type="select"
                            name="contactType"
                            onChange={handleFilter}
                            value={filterInput.contactType}
                            onKeyDown={(e) =>
                              e.key === "Enter" && handleFilterSubmit()
                            }
                          >
                            <i className="mdi mdi-chevron-down"></i>
                            <option value="">All</option>
                            <option value="ORGANISATION">ORGANISATION</option>
                            <option value="PERSON">PERSON</option>
                          </Input>
                        </th>
                        <th>
                          <label htmlFor="contact-status" className="d-flex">Status</label>
                          <Input id="contact-status" name="status" type="select" value={filterInput.status}
                            onChange={handleFilter} style={{ minWidth: "130px" }}>
                            <option value="ACTIVE">Active</option>
                            <option value="ARCHIVED">Archived</option>
                            <option value="ALL">All</option>
                          </Input>
                        </th>
                        <th>
                          <label
                            className="d-flex"
                            onClick={() => handleSortByLabel("emailAddress")}
                          >
                            Email Address
                            <div className="associatedContacts-label-btn">
                              {sortOrder === "asc" &&
                              sortField === "emailAddress" ? (
                                <img
                                  src={upArrowColoured}
                                  alt="asc"
                                  className="label-btn-img-1"
                                />
                              ) : (
                                <img
                                  src={upArrow}
                                  alt="asc"
                                  className="label-btn-img-1"
                                />
                              )}
                              {sortOrder === "desc" &&
                              sortField === "emailAddress" ? (
                                <img
                                  src={downArrowColoured}
                                  alt="desc"
                                  className="label-btn-img-2"
                                />
                              ) : (
                                <img
                                  src={downArrow}
                                  alt="desc"
                                  className="label-btn-img-2"
                                />
                              )}
                            </div>
                          </label>
                          <Input
                            type="text"
                            placeholder="Email"
                            name="emailAddress"
                            onChange={handleFilter}
                            value={filterInput.emailAddress}
                            onKeyDown={(e) =>
                              e.key === "Enter" && handleFilterSubmit()
                            }
                          />
                        </th>
                        <th>
                          <label
                            className="d-flex"
                            onClick={() => handleSortByLabel("telephoneNumber")}
                          >
                            Phone Number
                            <div className="associatedContacts-label-btn">
                              {sortOrder === "asc" &&
                              sortField === "telephoneNumber" ? (
                                <img
                                  src={upArrowColoured}
                                  alt="asc"
                                  className="label-btn-img-1"
                                />
                              ) : (
                                <img
                                  src={upArrow}
                                  alt="asc"
                                  className="label-btn-img-1"
                                />
                              )}
                              {sortOrder === "desc" &&
                              sortField === "telephoneNumber" ? (
                                <img
                                  src={downArrowColoured}
                                  alt="desc"
                                  className="label-btn-img-2"
                                />
                              ) : (
                                <img
                                  src={downArrow}
                                  alt="desc"
                                  className="label-btn-img-2"
                                />
                              )}
                            </div>
                          </label>
                          <Input
                            type="text"
                            placeholder="Telephone Number"
                            name="telephoneNumber"
                            onChange={handleFilter}
                            onKeyDown={(e) =>
                              e.key === "Enter" && handleFilterSubmit()
                            }
                            value={filterInput.telephoneNumber}
                          />
                        </th>
                        <th>
                          <div className="d-flex gap-1">
                            <Button
                              onClick={handleFilterSubmit}
                              color="success"
                              className="mx-1"
                            >
                              <MdSearch size={18} />
                            </Button>
                            <Button
                            type="button"
                            color="danger"
                            className="mx-1"
                              onClick={handleClearFilter}
                          >
                            <MdFilterAltOff size={18} />
                          </Button>
                          </div>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredData?.length === 0 ? (
                        <tr>
                          <td colSpan={10} style={{ textAlign: "center" }}>
                            <p>No records to display</p>
                          </td>
                        </tr>
                      ) : (
                        <>
                          {filteredData.map((contact, index) => {
                            const firstName = contactDisplayValue(contact.firstName);
                            const lastName = contactDisplayValue(contact.lastName);
                            const company = contactDisplayValue(contact.organisation);
                            const email = contactDisplayValue(contact.emailId1, contact.emailId2, contact.emailAddress);
                            const phone = contactDisplayValue(contact.phoneNumber1, contact.phoneNumber2, contact.telephoneNumber);
                            if (index % 2 == 0)
                              return (
                                <tr
                                  key={index}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenSelectedContact(contact);
                                  }}
                                  className="pe-cursor"
                                >
                                  <td>
                                    <Input
                                      type="checkbox"
                                      onClick={(e) => e.stopPropagation()}
                                      onChange={() =>
                                        handleSelectContact(contact, index)
                                      }
                                      checked={isContactSelected(index)}
                                    />
                                  </td>
                                  <td>
                                    {firstName}
                                  </td>
                                  <td>
                                    {lastName}
                                  </td>
                                  <td>{company}</td>
                                  <td>
                                    <OverlayTrigger
                                      key="bottom"
                                      placement="bottom-start"
                                      overlay={
                                        <Tooltip id={`tooltip-bottom`}>
                                          {contact.contactType === "PERSON" && (
                                            <p
                                              style={{ textAlign: "left" }}
                                              className="mb-0"
                                            >
                                              {contact?.role
                                                ? contact.role
                                                : ""}
                                            </p>
                                          )}
                                          {contact.contactType ===
                                            "ORGANISATION" && (
                                            <p
                                              style={{ textAlign: "left" }}
                                              className="mb-0"
                                            >
                                              {contact.subType
                                                ? contact.subType
                                                : ""}
                                            </p>
                                          )}
                                        </Tooltip>
                                      }
                                    >
                                      <p className="mb-0">
                                        {contact.contactType === "PERSON" &&
                                          convertSubstring(contact.role, 9)}
                                        {contact.contactType ===
                                          "ORGANISATION" &&
                                          convertSubstring(contact.subType, 9)}
                                      </p>
                                    </OverlayTrigger>
                                  </td>
                                  <td>
                                    <p className="mb-0">
                                      {contact.contactType}
                                    </p>
                                  </td>
                                  <td>
                                    <Badge color={contact.status === "ARCHIVED" ? "secondary" : contact.status === "ACTIVE" ? "success" : "light"}>
                                      {contact.status === "ARCHIVED" ? "Archived" : contact.status === "ACTIVE" ? "Active" : "—"}
                                    </Badge>
                                  </td>
                                  <td>
                                    <OverlayTrigger
                                      key="bottom"
                                      placement="bottom-start"
                                      overlay={
                                        <Tooltip id={`tooltip-bottom`}>
                                          <p
                                            style={{ textAlign: "left" }}
                                            className="mb-0"
                                          >
                                            {email}
                                          </p>
                                        </Tooltip>
                                      }
                                    >
                                      <p className="mb-0">
                                        {convertSubstring(email, 15)}
                                      </p>
                                    </OverlayTrigger>
                                  </td>
                                  <td>
                                    <p className="mb-0">
                                      {phone}
                                    </p>
                                  </td>
                                  <td></td>
                                </tr>
                              );
                            else {
                              return (
                                <tr
                                  key={index}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenSelectedContact(contact);
                                  }}
                                  className="pe-cursor"
                                >
                                  <td>
                                    <Input
                                      type="checkbox"
                                      onClick={(e) => e.stopPropagation()}
                                      onChange={() =>
                                        handleSelectContact(contact, index)
                                      }
                                      checked={isContactSelected(index)}
                                    />
                                  </td>
                                  <td>
                                    <p className="mb-0">
                                      {firstName}
                                    </p>
                                  </td>
                                  <td>
                                    <p className="mb-0">
                                      {lastName}
                                    </p>
                                  </td>
                                  <td>
                                    <p className="mb-0">
                                      {company}
                                    </p>
                                  </td>
                                  <td>
                                    <OverlayTrigger
                                      key="bottom"
                                      placement="bottom-start"
                                      overlay={
                                        <Tooltip id={`tooltip-bottom`}>
                                          {contact.contactType === "PERSON" && (
                                            <p
                                              style={{ textAlign: "left" }}
                                              className="mb-0"
                                            >
                                              {contact?.role
                                                ? contact.role
                                                : ""}
                                            </p>
                                          )}
                                          {contact.contactType ===
                                            "ORGANISATION" && (
                                            <p
                                              style={{ textAlign: "left" }}
                                              className="mb-0"
                                            >
                                              {contact.subType
                                                ? contact.subType
                                                : ""}
                                            </p>
                                          )}
                                        </Tooltip>
                                      }
                                    >
                                      <p className="mb-0">
                                        {contact.contactType === "PERSON" &&
                                          convertSubstring(contact.role, 9)}
                                        {contact.contactType ===
                                          "ORGANISATION" &&
                                          convertSubstring(contact.subType, 9)}
                                      </p>
                                    </OverlayTrigger>
                                  </td>
                                  <td>
                                    <p className="mb-0">
                                      {contact.contactType}
                                    </p>
                                  </td>
                                  <td>
                                    <Badge color={contact.status === "ARCHIVED" ? "secondary" : contact.status === "ACTIVE" ? "success" : "light"}>
                                      {contact.status === "ARCHIVED" ? "Archived" : contact.status === "ACTIVE" ? "Active" : "—"}
                                    </Badge>
                                  </td>
                                  <td>
                                    <OverlayTrigger
                                      key="bottom"
                                      placement="bottom-start"
                                      overlay={
                                        <Tooltip id={`tooltip-bottom`}>
                                          <p
                                            style={{ textAlign: "left" }}
                                            className="mb-0"
                                          >
                                            {email}
                                          </p>
                                        </Tooltip>
                                      }
                                    >
                                      <p className="mb-0">
                                        {convertSubstring(email, 15)}
                                      </p>
                                    </OverlayTrigger>
                                  </td>
                                  <td>
                                    <p className="mb-0">
                                      {phone}
                                    </p>
                                  </td>
                                  <td></td>
                                </tr>
                              );
                            }
                          })}
                        </>
                      )}
                    </tbody>
                  </Table>
                </div>
                <CardBody className="mt-2">
                  {!isLoading && (
                    <Pagination
                      pageNo={pageNo}
                      pageSize={pageSize}
                      totalRecords={totalRecords}
                      totalPages={totalPages}
                      handlePreviousPage={handlePreviousPage}
                      handleNextPage={handleNextPage}
                      handleJumpToPage={handleJumpToPage}
                      changeNumberOfRows={changeNumberOfRows}
                    />
                  )}
                </CardBody>
                {confirmScreen && (
                  <Modal
                    isOpen={confirmScreen}
                    toggle={() => setConfirmScreen(false)}
                    backdrop="static"
                    scrollable={true}
                    size="md"
                    centered
                  >
                    <ModalHeader
                      toggle={() => setConfirmScreen(false)}
                      className="bg-light p-3"
                    >
                      Confirm Your Action
                    </ModalHeader>
                    <ModalBody>
                      <ConfirmationPopup
                        closeForm={() => setConfirmScreen(false)}
                        setBoolVal={setBoolVal}
                        ids={selectedContactId}
                        types={selectedContactType}
                        setAllInitial={handleSetInitial}
                      />
                    </ModalBody>
                  </Modal>
                )}

                {isLoading && <LoadingPage />}
              </>
            ) : (
              <SingleContact
                refreshList={setBoolVal}
                contact={selectedContact}
                source={source}
                setSelectedContact={setSelectedContact}
                companyList={companyList}
                personList={personList}
              />
            )}
          </Card>
        </Container>
      </div>
    </Fragment>
  );
}

export default Contacts;
