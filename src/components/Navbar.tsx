import React from "react";
import { Link } from "react-router-dom"; // Assuming you use React Router for navigation

const Navbar = () => {
  return (
    <nav className="bg-blue-600 text-white p-4">
      <ul className="flex space-x-4">
        <li>
          <Link to="/" className="hover:text-gray-200">Dashboard</Link>
        </li>
        <li>
          <Link to="/products" className="hover:text-gray-200">Products</Link>
        </li>
        <li>
          <Link to="/competitors" className="hover:text-gray-200">Competitors</Link>
        </li>
        <li>
          <Link to="/alerts" className="hover:text-gray-200">Alerts</Link>
        </li>
      </ul>
    </nav>
  );
};

export { Navbar };