import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { Col, Collapse, Row } from 'reactstrap';
import withRouter from '../../Components/Common/withRouter';

//i18n
import { withTranslation } from 'react-i18next';

// Import Data
import navdata from '../LayoutMenuData';

const HorizontalLayout = (props) => {
  const [menuItems, setMenuItems] = useState([]);
  const navData = navdata().props.children;

  useEffect(() => {
    setMenuItems(navData);
  }, [navData]);

  const path = props.router.location.pathname;

  const initMenu = () => {
    const pathName = process.env.PUBLIC_URL + path;
    const ul = document.getElementById('navbar-nav');
    const items = ul.getElementsByTagName('a');
    let itemsArray = [...items]; // converts NodeList to Array
    removeActivation(itemsArray);
    let matchingMenuItem = itemsArray.find((x) => {
      return x.pathname === pathName;
    });
    if (matchingMenuItem) {
      activateParentDropdown(matchingMenuItem);
    }
  };

  function activateParentDropdown(item) {
    item.classList.add('active');
    let parentCollapseDiv = item.closest('.collapse.menu-dropdown');

    if (parentCollapseDiv) {
      // to set aria expand true remaining
      parentCollapseDiv.classList.add('show');
      parentCollapseDiv.parentElement.children[0].classList.add('active');
      parentCollapseDiv.parentElement.children[0].setAttribute(
        'aria-expanded',
        'true'
      );
      if (parentCollapseDiv.parentElement.closest('.collapse.menu-dropdown')) {
        parentCollapseDiv.parentElement.closest('.collapse').classList.add('show');
        var parentParentCollapse =
          parentCollapseDiv.parentElement.closest('.collapse')
            .previousElementSibling;
        if (parentParentCollapse) {
          parentParentCollapse.classList.add('active');
          if (
            parentParentCollapse.closest('.collapse.menu-dropdown')
          ) {
            parentParentCollapse.closest('.collapse.menu-dropdown').classList.add('show');
          }
        }
      }
      return false;
    }
    return false;
  }

  const removeActivation = (items) => {
    let actiItems = items.filter((x) => x.classList.contains('active'));

    actiItems.forEach((item) => {
      if (item.classList.contains('menu-link')) {
        if (!item.classList.contains('active')) {
          item.setAttribute('aria-expanded', false);
        }
        if (item.nextElementSibling) {
          item.nextElementSibling.classList.remove('show');
        }
      }
      if (item.classList.contains('nav-link')) {
        if (item.nextElementSibling) {
          item.nextElementSibling.classList.remove('show');
        }
        item.setAttribute('aria-expanded', false);
      }
      item.classList.remove('active');
    });
  };

  return (
    <React.Fragment>
      {(menuItems || []).map((item, key) => {
        if (item.show) {
          return (
            <React.Fragment key={key}>
              {/* Main Header */}
              {!item['isHeader'] ? (
                item.subItems ? (
                  <li className='nav-item'>
                    <Link
                      onClick={item.click}
                      className='nav-link menu-link'
                      to={item.link ? item.link : '/#'}
                      data-bs-toggle='collapse'
                    >
                      <i className={item.icon}></i>{' '}
                      <span data-key='t-apps'>{props.t(item.label)}</span>
                    </Link>
                    <Collapse
                      className={
                        item.id === 'baseUi' && item.subItems.length > 13
                          ? 'menu-dropdown mega-dropdown-menu'
                          : 'menu-dropdown'
                      }
                      isOpen={item.stateVariables}
                      id='sidebarApps'
                    >
                      {/* subItms  */}
                      {item.id === 'baseUi' && item.subItems.length > 13 ? (
                        <React.Fragment>
                          <Row>
                            {item.subItems &&
                              (item.subItems || []).map((subItem, key) => {
                                if (subItem.show) {
                                  return (
                                    <React.Fragment key={key}>
                                      {key % 2 === 0 ? (
                                        <Col lg={4}>
                                          <ul className='nav nav-sm flex-column'>
                                            <li className='nav-item'>
                                              <Link
                                                to={item.subItems[key].link}
                                                className='nav-link'
                                              >
                                                {item.subItems[key].label}
                                              </Link>
                                            </li>
                                          </ul>
                                        </Col>
                                      ) : (
                                        <Col lg={4}>
                                          <ul className='nav nav-sm flex-column'>
                                            <li className='nav-item'>
                                              <Link
                                                to={item.subItems[key].link}
                                                className='nav-link'
                                              >
                                                {item.subItems[key].label}
                                              </Link>
                                            </li>
                                          </ul>
                                        </Col>
                                      )}
                                    </React.Fragment>
                                  );
                                } else {
                                  return null;
                                }
                              })}
                          </Row>
                        </React.Fragment>
                      ) : (
                        <ul className='nav nav-sm flex-column test'>
                          {item.subItems &&
                            (item.subItems || []).map((subItem, key) => {
                              if (subItem.show) {
                                return (
                                  <React.Fragment key={key}>
                                    {!subItem.isChildItem ? (
                                      <li className='nav-item'>
                                        <Link
                                          to={subItem.link ? subItem.link : '/#'}
                                          className='nav-link'
                                        >
                                          {props.t(subItem.label)}
                                        </Link>
                                      </li>
                                    ) : (
                                      <li className='nav-item'>
                                        <Link
                                          onClick={subItem.click}
                                          className='nav-link'
                                          to='/#'
                                          data-bs-toggle='collapse'
                                        >
                                          {' '}
                                          {props.t(subItem.label)}
                                        </Link>
                                        <Collapse
                                          className='menu-dropdown'
                                          isOpen={subItem.stateVariables}
                                          id='sidebarEcommerce'
                                        >
                                          <ul className='nav nav-sm flex-column'>
                                            {/* child subItms  */}
                                            {subItem.childItems &&
                                              (subItem.childItems || []).map(
                                                (subChildItem, key) => {
                                                  if (subChildItem.show) {
                                                    return (
                                                      <React.Fragment key={key}>
                                                        {!subChildItem.isChildItem ? (
                                                          <li className='nav-item'>
                                                            <Link
                                                              to={
                                                                subChildItem.link
                                                                  ? subChildItem.link
                                                                  : '/#'
                                                              }
                                                              className='nav-link'
                                                            >
                                                              {props.t(
                                                                subChildItem.label
                                                              )}
                                                            </Link>
                                                          </li>
                                                        ) : (
                                                          <li className='nav-item'>
                                                            <Link
                                                              onClick={
                                                                subChildItem.click
                                                              }
                                                              className='nav-link'
                                                              to='/#'
                                                              data-bs-toggle='collapse'
                                                            >
                                                              {' '}
                                                              {props.t(
                                                                subChildItem.label
                                                              )}
                                                            </Link>
                                                            <Collapse
                                                              className='menu-dropdown'
                                                              isOpen={
                                                                subChildItem.stateVariables
                                                              }
                                                              id='sidebarEcommerce'
                                                            >
                                                              <ul className='nav nav-sm flex-column'>
                                                                {/* child subItms  */}
                                                                {subChildItem.childItems &&
                                                                  (
                                                                    subChildItem.childItems ||
                                                                    []
                                                                  ).map(
                                                                    (
                                                                      subSubChildItem,
                                                                      key
                                                                    ) => {
                                                                      if (subSubChildItem.show) {
                                                                        return (
                                                                          <li
                                                                            className='nav-item apex'
                                                                            key={key}
                                                                          >
                                                                            <Link
                                                                              to={
                                                                                subSubChildItem.link
                                                                                  ? subSubChildItem.link
                                                                                  : '/#'
                                                                              }
                                                                              className='nav-link'
                                                                            >
                                                                              {props.t(
                                                                                subSubChildItem.label
                                                                              )}
                                                                            </Link>
                                                                          </li>
                                                                        );
                                                                      } else {
                                                                        return null;
                                                                      }
                                                                    }
                                                                  )}
                                                              </ul>
                                                            </Collapse>
                                                          </li>
                                                        )}
                                                      </React.Fragment>
                                                    );
                                                  } else {
                                                    return null;
                                                  }
                                                }
                                              )}
                                          </ul>
                                        </Collapse>
                                      </li>
                                    )}
                                  </React.Fragment>
                                );
                              } else {
                                return null;
                              }
                            })}
                        </ul>
                      )}
                    </Collapse>
                  </li>
                ) : (
                  <li className='nav-item'>
                    <Link
                      className='nav-link menu-link'
                      to={item.link ? item.link : '/#'}
                    >
                      <i className={item.icon}></i>{' '}
                      <span>{props.t(item.label)}</span>
                      {item.badge}
                    </Link>
                  </li>
                )
              ) : (
                <li className='menu-title'>
                  <span data-key='t-menu'>{props.t(item.label)}</span>
                </li>
              )}
            </React.Fragment>
          );
        } else {
          return null;
        }
      })}
      {/* menu Items */}
    </React.Fragment>
  );
};

HorizontalLayout.propTypes = {
  location: PropTypes.object,
  t: PropTypes.any,
};

export default withRouter(withTranslation()(HorizontalLayout));
