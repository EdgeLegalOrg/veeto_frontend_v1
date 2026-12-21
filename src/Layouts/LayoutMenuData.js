import {
  AUTHORISETRUSTPAYMENT,
  MANAGETRUSTACCOUNT,
  PREPARETRUSTPAYMENT,
  VIEWACCOUNTINGTAB,
  VIEWADMINTAB,
  VIEWFEEDBACKREVIEW,
  VIEWFEESBILLEDREPORT,
  VIEWOWNFEESONLY,
  VIEWMATTERSOPENEDREPORT,
  VIEWOUTSTANDINGINVOICESREPORT,
  VIEWSETTLEMENTSDUEREPORT,
  VIEWTRUSTACCOUNTING,
  VIEWXEROADMINTAB,
} from "pages/Edge/utils/RightConstants";
import { checkHasPermission } from "pages/Edge/utils/utilFunc";
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import UnreadMessageBadge from "../pages/Edge/components/Messaging/UnreadMessageBadge";

const Navdata = () => {
  const history = useNavigate();
  //state data
  const [isDashboard, setIsDashboard] = useState(false);
  const [isAccount, setIsAccount] = useState(false);
  const [isReports, setIsReports] = useState(false);

  const [isApps, setIsApps] = useState(false);
  const [isAuth, setIsAuth] = useState(false);
  const [isPages, setIsPages] = useState(false);
  const [isBaseUi, setIsBaseUi] = useState(false);
  const [isAdvanceUi, setIsAdvanceUi] = useState(false);
  const [isForms, setIsForms] = useState(false);
  const [isTables, setIsTables] = useState(false);
  const [isCharts, setIsCharts] = useState(false);
  const [isIcons, setIsIcons] = useState(false);
  const [isMaps, setIsMaps] = useState(false);
  const [isMultiLevel, setIsMultiLevel] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isChecklist, setChecklist] = useState(false);
  const [isTrust, setIsTrust] = useState(false);

  const [iscurrentState, setIscurrentState] = useState("Dashboard");

  function updateIconSidebar(e) {
    if (e?.target && e.target.getAttribute("subitems")) {
      const ul = document.getElementById("two-column-menu");
      const iconItems = ul.querySelectorAll(".nav-icon.active");
      let activeIconItems = [...iconItems];
      activeIconItems.forEach((item) => {
        item.classList.remove("active");
        let id = item.getAttribute("subitems");
        if (document.getElementById(id))
          document.getElementById(id).classList.remove("show");
      });
    }
  }

  const reportSubItems = [
    {
      id: "mattersOpened",
      label: "Matters Opened",
      link: "/reports/matters-opened",
      show: checkHasPermission(VIEWMATTERSOPENEDREPORT),
      parentId: "reports",
    },
    {
      id: "settlementsDue",
      label: "Settlements Due",
      link: "/reports/settlements-due",
      show: checkHasPermission(VIEWSETTLEMENTSDUEREPORT),
      parentId: "reports",
    },
    {
      id: "feesBilled",
      label: "Fees Billed",
      link: "/reports/fees-billed",
      show: checkHasPermission(VIEWFEESBILLEDREPORT) || checkHasPermission(VIEWOWNFEESONLY),
      parentId: "reports",
    },
    {
      id: "outstandingInvoices",
      label: "Outstanding Invoices",
      link: "/reports/outstanding-invoices",
      show: checkHasPermission(VIEWOUTSTANDINGINVOICESREPORT),
      parentId: "reports",
    },
  ];

  const hasReportAccess = reportSubItems.filter((item) => item.show).length > 0;

  useEffect(() => {
    document.body.classList.remove("twocolumn-panel");
    if (iscurrentState !== "Dashboard") {
      setIsDashboard(false);
    }
    if (iscurrentState !== "Reports") {
      setIsReports(false);
    }
    if (iscurrentState !== "Apps") {
      setIsApps(false);
    }
    if (iscurrentState !== "Admin") {
      setIsAdmin(false);
    }
    if (iscurrentState !== "Auth") {
      setIsAuth(false);
    }
    if (iscurrentState !== "Pages") {
      setIsPages(false);
    }
    if (iscurrentState !== "BaseUi") {
      setIsBaseUi(false);
    }
    if (iscurrentState !== "AdvanceUi") {
      setIsAdvanceUi(false);
    }
    if (iscurrentState !== "Forms") {
      setIsForms(false);
    }
    if (iscurrentState !== "Tables") {
      setIsTables(false);
    }
    if (iscurrentState !== "Charts") {
      setIsCharts(false);
    }
    if (iscurrentState !== "Icons") {
      setIsIcons(false);
    }
    if (iscurrentState !== "Maps") {
      setIsMaps(false);
    }
    if (iscurrentState !== "MuliLevel") {
      setIsMultiLevel(false);
    }
    if (iscurrentState === "Widgets") {
      history("/widgets");
      document.body.classList.add("twocolumn-panel");
    }
    if (iscurrentState === "Matters") {
      history("/Matters");
      document.body.classList.add("twocolumn-panel");
    }
    if (iscurrentState === "Documents") {
      history("/team-precedents");
      document.body.classList.add("twocolumn-panel");
    }
    if (iscurrentState === "Contacts") {
      history("/Contacts");
      document.body.classList.add("twocolumn-panel");
    }
    if (iscurrentState === "SafeCustody") {
      history("/safe-custody");
      document.body.classList.add("twocolumn-panel");
    }

    if (iscurrentState === "Property") {
      history("/property");
      document.body.classList.add("twocolumn-panel");
    }
  }, [
    history,
    iscurrentState,
    isDashboard,
    isApps,
    isAuth,
    isPages,
    isBaseUi,
    isAdvanceUi,
    isForms,
    isTables,
    isCharts,
    isIcons,
    isMaps,
    isMultiLevel,
    isAccount,
    isAdmin,
  ]);

  const closeNavWithSubItems = () => {
    setIsAccount(false);
    setIsReports(false);
    setChecklist(false);
    setIsAdmin(false);
  };

  const menuItems = [
    {
      label: "Edge Menu",
      isHeader: true,
    },
    {
      id: "Matters",
      label: "Matters",
      icon: "ri-stack-line",
      link: "/Matters",
      show: true,
      click: function (e) {
        e.preventDefault();
        // closeNavWithSubItems();
        setIscurrentState("Matters");
      },
    },
    {
      id: "Documents",
      label: "Team Precedents",
      icon: " ri-file-copy-2-line",
      link: "/team-precedents",
      show: true,
      click: function (e) {
        e.preventDefault();
        // closeNavWithSubItems();
        setIscurrentState("Documents");
      },
    },
    {
      id: "Contacts",
      label: "Contacts",
      icon: "ri-contacts-book-line",
      link: "/Contacts",
      show: true,
      click: function (e) {
        e.preventDefault();
        // closeNavWithSubItems();
        setIscurrentState("Contacts");
      },
    },
    {
      id: "Messages",
      label: "Messages",
      badge: <UnreadMessageBadge />,
      icon: "ri-message-3-line",
      link: "/messages",
      show: true,
    },
    {
      id: "safe-custody",
      label: "Safe Custody",
      icon: " ri-safe-line",
      link: "/safe-custody",
      show: true,
      click: function (e) {
        e.preventDefault();
        // closeNavWithSubItems();
        setIscurrentState("SafeCustody");
      },
    },
    {
      id: "property",
      label: "Property",
      icon: "ri-building-line",
      link: "/property",
      show: true,
      click: function (e) {
        e.preventDefault();
        // closeNavWithSubItems();
        setIscurrentState("Property");
      },
    },
    {
      id: "reports",
      label: "Reports",
      icon: "ri-file-chart-line",
      link: "/#",
      show: hasReportAccess,
      stateVariables: isReports,
      click: function (e) {
        e.preventDefault();
        setIsReports(!isReports);
        setIscurrentState("Reports");
        updateIconSidebar(e);
      },
      subItems: reportSubItems,
    },
    {
      id: "account",
      label: "Accounting",
      icon: " ri-account-box-line",
      link: "/#",
      show: checkHasPermission(VIEWACCOUNTINGTAB),
      stateVariables: isAccount,
      click: function (e) {
        e.preventDefault();
        setIsAccount(!isAccount);
        setIscurrentState("Account");
        updateIconSidebar(e);
      },
      subItems: [
        {
          id: "depositSlip",
          label: "Deposit Slip",
          link: "/account-deposit-slip",
          show: true,
          parentId: "account",
        },
        {
          id: "invoiceList",
          label: "Invoice List",
          link: "/account-invoice-list",
          show: true,
          parentId: "account",
        },
        {
          id: "invoiceTemplate",
          label: "Invoice Template",
          link: "/account-invoice-template",
          show: true,
          parentId: "account",
        },
        {
          id: "payments",
          label: "Payments",
          link: "/account-payment-list",
          show: true,
          parentId: "account",
        },
        {
          id: "serviceLines",
          label: "Service Lines",
          link: "/account-service-lines",
          show: true,
          parentId: "account",
        },
        {
          id: "xeroAdmin",
          label: "Xero Connect",
          link: "/account-xero-admin",
          show: checkHasPermission(VIEWXEROADMINTAB),
          parentId: "account",
        },
      ],
    },
    {
      id: "trust",
      label: "Trust Accounting",
      icon: "ri-safe-2-line",
      link: "/#",
      show: checkHasPermission(VIEWTRUSTACCOUNTING),
      stateVariables: isTrust,
      click: function (e) {
        e.preventDefault();
        setIsTrust(!isTrust);
        setIscurrentState("Trust");
        updateIconSidebar(e);
      },
      subItems: [
        {
          id: "trustLedgers",
          label: "Ledgers",
          link: "/trust-ledgers",
          show: true,
          parentId: "trust",
        },
        {
          id: "trustAuthorisations",
          label: "Authorisations",
          link: "/trust-authorisations",
          // Shown to preparers as well as authorisers: a preparer needs to see
          // that what they entered is still sitting unreleased, and hiding the
          // queue from them produces duplicate entries, not security.
          show:
            checkHasPermission(AUTHORISETRUSTPAYMENT) ||
            checkHasPermission(PREPARETRUSTPAYMENT),
          parentId: "trust",
        },
        {
          id: "trustReports",
          label: "Reports",
          link: "/trust-reports",
          show: true,
          parentId: "trust",
        },
        {
          id: "trustReconciliation",
          label: "Reconciliation",
          link: "/trust-reconciliation",
          show: true,
          parentId: "trust",
        },
        {
          id: "trustMonthEnd",
          label: "Month End",
          link: "/trust-month-end",
          show: true,
          parentId: "trust",
        },
        {
          id: "trustStatements",
          label: "Client Statements",
          link: "/trust-statements",
          show: true,
          parentId: "trust",
        },
        {
          id: "trustCompliance",
          label: "Compliance",
          link: "/trust-compliance",
          show: true,
          parentId: "trust",
        },
        {
          id: "trustAccounts",
          label: "Accounts & Signatories",
          link: "/trust-accounts",
          show: checkHasPermission(MANAGETRUSTACCOUNT),
          parentId: "trust",
        },
      ],
    },
    {
      id: "admin",
      label: "Admin",
      icon: "ri-apps-2-line",
      link: "/#",
      show: checkHasPermission(VIEWADMINTAB),
      click: function (e) {
        e.preventDefault();
        setIsAdmin(!isAdmin);
        setIscurrentState("Admin");
        updateIconSidebar(e);
      },
      stateVariables: isAdmin,
      subItems: [
        {
          id: "checklist",
          label: "Checklist",
          link: "/#",
          show: true,
          parentId: "admin",
          click: function (e) {
            e.preventDefault();
            setChecklist(!isChecklist);
          },
          stateVariables: isChecklist,
          isChildItem: true,
          childItems: [
            // Task List and Task Groups are hidden: tasks are now typed
            // directly on the Check List screen and groups are managed from
            // the popup there, so both screens are redundant. The routes are
            // left in place so existing links still resolve.
            {
              id: 1,
              label: "Task List",
              link: "/admin-checklist-taskList",
              show: false,
              parentId: "admin",
            },
            {
              id: 1,
              label: "Check List",
              link: "/admin-checklist-checkList",
              show: true,
              parentId: "admin",
            },
            {
              id: 1,
              label: "Task Groups",
              link: "/admin-checklist-taskGroups",
              show: true,
              parentId: "admin",
            },
            {
              id: 1,
              label: "Link To Matter",
              link: "/admin-checklist-linkToMatter",
              show: true,
              parentId: "admin",
            },
          ],
        },
        {
          id: "loggedInUsers",
          label: "Logged In Users",
          link: "/admin-logged-in-users",
          show: true,
          parentId: "admin",
        },
        {
          id: "notifications",
          label: "Notifications",
          link: "/admin-notifications",
          show: true,
          parentId: "admin",
        },
        {
          id: "companyInfo",
          label: "Company Details",
          link: "/admin-company-info",
          show: true,
          parentId: "admin",
        },
        {
          id: "letterHeads",
          label: "Letterheads",
          link: "/admin-letterheads",
          show: true,
          parentId: "admin",
        },
        {
          id: "manageRoles",
          label: "Manage Roles",
          link: "/admin-manage-roles",
          show: true,
          parentId: "admin",
        },
        {
          id: "manageUsers",
          label: "Manage Users",
          link: "/admin-manage-users",
          show: true,
          parentId: "admin",
        },
        {
          id: "manageStaff",
          label: "Manage Staff",
          link: "/admin-manage-staff",
          show: true,
          parentId: "admin",
        },
        {
          id: "Precedents",
          label: "Precedents",
          link: "/admin-precedents",
          show: true,
          parentId: "admin",
        },
        {
          id: "siteInfo",
          label: "Site Info",
          link: "/admin-site-info",
          show: true,
          parentId: "admin",
        },
        {
          id: "systemSettings",
          label: "System Settings",
          link: "/admin-system-settings",
          show: checkHasPermission(VIEWADMINTAB),
          parentId: "admin",
        },
        {
          id: "systemNumerals",
          label: "System Numerals",
          link: "/admin-system-numerals",
          show: true,
          parentId: "admin",
        },
        {
          id: "storageType",
          label: "Storage Type",
          link: "/admin-storage-type",
          show: true,
          parentId: "admin",
        },
        {
          id: "feedbackReview",
          label: "Feedback Review",
          link: "/admin-feedback-review",
          // Responses carry the respondent's name, so this is gated on a right
          // that has to be ticked deliberately in Manage Roles rather than
          // shown to everyone who can open the Admin menu.
          show: checkHasPermission(VIEWFEEDBACKREVIEW),
          parentId: "admin",
        },
      ],
    },
    // Last top-level entry, so it sits at the bottom of the left sidebar.
    // Open to everyone: the point of a post-migration review is to hear from
    // the people who were moved, not only from those with admin rights.
    {
      id: "giveFeedback",
      label: "Give Feedback",
      icon: "ri-feedback-line",
      link: "/feedback",
      show: true,
      click: function (e) {
        e.preventDefault();
        setIscurrentState("GiveFeedback");
      },
    },
  ];
  return <React.Fragment>{menuItems}</React.Fragment>;
};
export default Navdata;
