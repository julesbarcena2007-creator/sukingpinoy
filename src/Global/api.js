export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request(path, options) {
  const response = await fetch(path, options);
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      data?.message || `Request failed with status ${response.status}.`,
      response.status,
    );
  }
  return data;
}

export function apiRequest(path, { method = "GET", body } = {}) {
  return request(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function uploadProductImage(file) {
  const formData = new FormData();
  formData.append("image", file);
  return request("/api/uploads/products", {
    method: "POST",
    body: formData,
  });
}

export function updateAccountProfile(storeName, imageFile) {
  const formData = new FormData();
  formData.append("storeName", storeName);
  if (imageFile) formData.append("image", imageFile);
  return request("/api/account/profile", {
    method: "PUT",
    body: formData,
  });
}
