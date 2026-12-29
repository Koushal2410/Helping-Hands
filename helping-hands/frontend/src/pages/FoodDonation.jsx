import { Navigate } from 'react-router-dom';
export default function FoodDonation() {
  return <Navigate to="/donate?type=food" replace />;
}
