import ReportDashboard from "../pages/Edge/components/Reports/ReportDashboard";
import React from 'react';
import { Navigate } from 'react-router-dom';

import Settings from '../pages/Profile/Settings/Settings';

//login
import Login from '../pages/Authentication/Login';
import ForgetPasswordPage from '../pages/Authentication/ForgetPassword';
import ResetPasswordPage from '../pages/Authentication/ResetPassword';
import Logout from '../pages/Authentication/Logout';
import Register from '../pages/Authentication/Register';

// User Profile
import UserProfile from '../pages/Authentication/user-profile';

import MatterList from '../pages/Edge/components/Matters/MatterList';
import Contact from '../pages/Edge/components/contacts/contacts';
import DocumentPage from '../pages/Edge/components/Document/DocumentPage';
import TeamPrecedentPage from '../pages/Edge/components/TeamPrecedents/TeamPrecedentPage';
import MessagesPage from '../pages/Edge/components/Messaging/MessagesPage';
import AllSafeCustody from '../pages/Edge/components/safeCustody/AllSafeCustody';
import SafeCustodySection from '../pages/Edge/components/safeCustody/safeCustody';
import PropertyList from '../pages/Edge/components/property/property';
import SingleContact from '../pages/Edge/components/contacts/SingleContact';
import DepositListPage from '../pages/Edge/components/AccountingSection/DepositSlip/DepositListPage';
import ServiceLineListPage from '../pages/Edge/components/AccountingSection/ServiceLine/ServiceLineListPage';
import InvoiceListPage from '../pages/Edge/components/AccountingSection/InvoiceListing/InvoiceListPage';
import InvoiceTemplateList from '../pages/Edge/components/AccountingSection/InvoiceTemplate/InvoiceTemplateList';
import XeroAdmin from '../pages/Edge/components/AccountingSection/XeroAdmin/XeroAdmin';
import XeroListing from '../pages/Edge/components/AccountingSection/XeroAdmin/XeroConnected/ListingPage';

// Trust Accounting. Every screen is gated on ViewTrustAccounting by the menu
// and by the server; the routes themselves are inside AuthProtected like the
// rest, so a user who typed a trust URL without the right would reach a screen
// whose API calls all come back refused.
import TrustAccountsPage from '../pages/Edge/components/Trust/TrustAccountsPage';
import TrustLedgersPage from '../pages/Edge/components/Trust/TrustLedgersPage';
import TrustAuthorisationsPage from '../pages/Edge/components/Trust/TrustAuthorisationsPage';
import TrustReportsPage from '../pages/Edge/components/Trust/TrustReportsPage';
import TrustReconciliationPage from '../pages/Edge/components/Trust/TrustReconciliationPage';
import TrustMonthEndPage from '../pages/Edge/components/Trust/TrustMonthEndPage';
import TrustStatementsPage from '../pages/Edge/components/Trust/TrustStatementsPage';
import TrustCompliancePage from '../pages/Edge/components/Trust/TrustCompliancePage';
import SettingPage from '../pages/Edge/components/Admin/Settings/SettingPage';
import SystemSettingsPage from '../pages/Edge/components/Admin/Settings/SystemSettingsPage';
import ManageStaffPage from '../pages/Edge/components/Admin/Staff/ManageStaffPage';
import ManageRolePage from '../pages/Edge/components/Admin/Roles/ManageRolePage';
import ManageUserPage from '../pages/Edge/components/Admin/Users/ManageUserPage';
import CompanyInfoPage from '../pages/Edge/components/Admin/CompanyInfo/CompanyInfoPage';
import SiteInfoPage from '../pages/Edge/components/Admin/SiteInfo/SiteInfoPage';
import BaseTemplatePage from '../pages/Edge/components/Admin/BaseTemplates/BaseTemplatePage';
import ManageTemplate from '../pages/Edge/components/Admin/Templates/ManageTemplate';
import AddTaskList from '../pages/Edge/components/Admin/TaskList/TaskList';
import ListPage from '../pages/Edge/components/Admin/CheckList/ListPage';
import LinkedList from '../pages/Edge/components/Admin/LinkToMatter/LinkedList';
import NotificationList from '../pages/Edge/components/Admin/Notifications/NotificationList';
import TaskGroupList from '../pages/Edge/components/Admin/TaskGroups/TaskGroupList';
import SearchResults from '../pages/Edge/components/Search/SearchResults';
import SearchResultOpen from '../pages/Edge/components/Search/SearchResultOpen';
import LoggedInUsers from '../pages/Edge/components/Admin/Sessions/LoggedInUsers';
import FeedbackReview from '../pages/Edge/components/Admin/Feedback/FeedbackReview';
import GiveFeedback from '../pages/Edge/components/Feedback/GiveFeedback';
import PreviewInvoiceTemplate from '../pages/Edge/components/Matters/InvoiceTab/PreviewInvoiceTemplate';
import PaymentListPage from '../pages/Edge/components/AccountingSection/PaymentListing/PaymentListingPage';
import StorageTypePage from 'pages/Edge/components/Admin/Settings/StorageTypePage';

const authProtectedRoutes = [
  { path: "/reports", component: <ReportDashboard /> },
  { path: "/reports/matters-opened", component: <ReportDashboard /> },
  { path: "/reports/settlements-due", component: <ReportDashboard /> },
  { path: "/reports/fees-billed", component: <ReportDashboard /> },
  { path: "/reports/outstanding-invoices", component: <ReportDashboard /> },
  //Edge Routes
  { path: '/Matters', component: <MatterList /> },
  { path: '/matters', component: <MatterList /> },
  { path: '/Contacts', component: <Contact /> },
  { path: '/Documents', component: <DocumentPage /> },
  { path: '/team-precedents', component: <TeamPrecedentPage /> },
  { path: '/messages', component: <MessagesPage /> },
  { path: '/safe-custody', component: <AllSafeCustody /> },
  { path: '/safe-custody/:id', component: <SafeCustodySection /> },
  { path: '/property', component: <PropertyList /> },

  { path: '/singlecontact', component: <SingleContact /> },

  { path: '/account-deposit-slip', component: <DepositListPage /> },
  { path: '/account-service-lines', component: <ServiceLineListPage /> },
  { path: '/account-invoice-list', component: <InvoiceListPage /> },
  { path: '/account-payment-list', component: <PaymentListPage /> },
  {
    path: '/print-invoice/:invoiceId',
    exact: true,
    outsideLayout: true,
    component: <PreviewInvoiceTemplate fetchData={true} />,
  },

  { path: '/account-invoice-template', component: <InvoiceTemplateList /> },
  { path: '/account-xero-admin', component: <XeroAdmin /> },

  { path: '/account-xero-admin-connected', component: <XeroListing /> },

  { path: '/trust-accounts', component: <TrustAccountsPage /> },
  { path: '/trust-ledgers', component: <TrustLedgersPage /> },
  { path: '/trust-authorisations', component: <TrustAuthorisationsPage /> },
  { path: '/trust-reports', component: <TrustReportsPage /> },
  { path: '/trust-reconciliation', component: <TrustReconciliationPage /> },
  { path: '/trust-month-end', component: <TrustMonthEndPage /> },
  { path: '/trust-statements', component: <TrustStatementsPage /> },
  { path: '/trust-compliance', component: <TrustCompliancePage /> },

  { path: '/admin-system-numerals', component: <SettingPage /> },
  { path: '/admin-system-settings', component: <SystemSettingsPage /> },
  { path: '/admin-storage-type', component: <StorageTypePage /> },
  { path: '/admin-manage-staff', component: <ManageStaffPage /> },
  { path: '/admin-manage-roles', component: <ManageRolePage /> },
  { path: '/admin-manage-users', component: <ManageUserPage /> },
  { path: '/admin-company-info', component: <CompanyInfoPage /> },
  { path: '/admin-site-info', component: <SiteInfoPage /> },
  { path: '/admin-letterheads', component: <BaseTemplatePage /> },

  { path: '/admin-precedents', component: <ManageTemplate /> },
  { path: '/admin-checklist-taskList', component: <AddTaskList /> },
  { path: '/admin-checklist-checkList', component: <ListPage /> },
  { path: '/admin-checklist-linkToMatter', component: <LinkedList /> },
  { path: '/admin-notifications', component: <NotificationList /> },
  { path: '/admin-logged-in-users', component: <LoggedInUsers /> },
  { path: '/admin-checklist-taskGroups', component: <TaskGroupList /> },
  { path: '/admin-feedback-review', component: <FeedbackReview /> },
  { path: '/feedback', component: <GiveFeedback /> },
  { path: '/search', component: <SearchResults /> },
  { path: '/search/open', outsideLayout: true, component: <SearchResultOpen /> },

  // User Profile
  { path: '/profile', component: <UserProfile /> },
  { path: '/pages-profile-settings', component: <Settings /> },

  {
    path: '/',
    exact: true,
    component: <Navigate to='/dashboard' />,
  },

  { path: '*', component: <Navigate to='/Matters' /> },
];

const publicRoutes = [
  // Authentication Page
  { path: '/logout', component: <Logout /> },
  { path: '/login', component: <Login /> },
  { path: '/forgot-password', component: <ForgetPasswordPage /> },
  { path: '/reset-password', component: <ResetPasswordPage /> },
  { path: '/register', component: <Register /> },
];

export { authProtectedRoutes, publicRoutes };
