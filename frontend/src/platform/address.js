/** Builds the API's address object from the values of <AddressFields>. */
export const addressFrom = (values) => ({
  name: values.name,
  phone: values.phone,
  street: values.street,
  city: values.city,
  state: values.state,
  pincode: values.pincode,
  lat: Number(values.lat),
  lng: Number(values.lng),
})
