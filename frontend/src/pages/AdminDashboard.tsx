import React from 'react';
import { AdminPayments } from '../components/AdminPayments';

export default function AdminDashboard() {
  return (
    <div className="space-y-6 p-4">
      <h1 className="text-2xl font-bold text-gray-900">Admin boshqaruv paneli</h1>
      <AdminPayments />
    </div>
  );
}
