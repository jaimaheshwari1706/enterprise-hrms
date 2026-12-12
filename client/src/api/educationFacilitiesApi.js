import api from './axiosInstance';
const base='/education/facilities';
export const educationFacilitiesApi={
 transportRoutes:()=>api.get(`${base}/transport/routes`),createTransportRoute:(payload)=>api.post(`${base}/transport/routes`,payload),transportAssignments:()=>api.get(`${base}/transport/assignments`),assignTransport:(payload)=>api.post(`${base}/transport/assignments`,payload),endTransport:(id)=>api.patch(`${base}/transport/assignments/${id}/end`,{}),
 books:(params={})=>api.get(`${base}/library/books`,{params}),createBook:(payload)=>api.post(`${base}/library/books`,payload),loans:(params={})=>api.get(`${base}/library/loans`,{params}),issueBook:(payload)=>api.post(`${base}/library/loans`,payload),returnBook:(id)=>api.patch(`${base}/library/loans/${id}/return`,{}),
 rooms:()=>api.get(`${base}/hostel/rooms`),createRoom:(payload)=>api.post(`${base}/hostel/rooms`,payload),allocations:()=>api.get(`${base}/hostel/allocations`),allocateHostel:(payload)=>api.post(`${base}/hostel/allocations`,payload),endHostel:(id)=>api.patch(`${base}/hostel/allocations/${id}/end`,{}),
};
