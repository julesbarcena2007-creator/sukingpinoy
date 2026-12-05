import { useEffect, useRef, useState } from "react";
import { updateAccountProfile } from "./Global/api";
import Banner from "./Global/Banner";
import GenericButton from "./Global/GenericButton";
import GenericInput from "./Global/GenericInput";

function Profile({
  account,
  storeName,
  profileImage,
  onProfileUpdated,
  onSignOut,
}) {
  const [draftName, setDraftName] = useState(storeName);
  const [draftImage, setDraftImage] = useState(profileImage);
  const [imageFile, setImageFile] = useState(null);
  const [isReadingImage, setIsReadingImage] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const imageInputRef = useRef(null);
  const imageReaderRef = useRef(null);

  useEffect(
    () => () => {
      if (imageReaderRef.current?.readyState === FileReader.LOADING) {
        imageReaderRef.current.abort();
      }
    },
    [],
  );

  function handleImageChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    setError("");
    setStatus("");
    if (imageReaderRef.current?.readyState === FileReader.LOADING) {
      imageReaderRef.current.abort();
    }

    if (!file.type.startsWith("image/")) {
      setError("Choose an image file.");
      event.target.value = "";
      return;
    }

    const reader = new FileReader();
    imageReaderRef.current = reader;
    setImageFile(file);
    setIsReadingImage(true);
    setError("");
    setStatus("");
    reader.onload = () => {
      if (imageReaderRef.current !== reader) return;
      imageReaderRef.current = null;
      setIsReadingImage(false);
      if (typeof reader.result !== "string") {
        setImageFile(null);
        setDraftImage(profileImage);
        setError("The selected image could not be read.");
        return;
      }
      setDraftImage(reader.result);
    };
    reader.onerror = () => {
      if (imageReaderRef.current !== reader) return;
      imageReaderRef.current = null;
      setIsReadingImage(false);
      setImageFile(null);
      setDraftImage(profileImage);
      setError("The selected image could not be read.");
    };
    reader.onabort = () => {
      if (imageReaderRef.current !== reader) return;
      imageReaderRef.current = null;
      setIsReadingImage(false);
    };
    reader.readAsDataURL(file);
    event.target.value = "";
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const name = draftName.trim();
    if (!name) {
      setError("Enter a store name.");
      return;
    }

    setError("");
    setStatus("");
    setIsSaving(true);
    try {
      const { account: updatedAccount } = await updateAccountProfile(
        name,
        imageFile,
      );
      onProfileUpdated(updatedAccount);
      setDraftName(updatedAccount.storeName);
      setDraftImage(updatedAccount.profileImage);
      setImageFile(null);
      setStatus("Profile updated.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  }

  function handleCancel() {
    setDraftName(storeName);
    setDraftImage(profileImage);
    setImageFile(null);
    setError("");
    setStatus("");
    if (imageReaderRef.current?.readyState === FileReader.LOADING) {
      imageReaderRef.current.abort();
    }
    imageReaderRef.current = null;
    setIsReadingImage(false);
    if (imageInputRef.current) imageInputRef.current.value = "";
  }

  const initials = draftName.trim().slice(0, 2).toUpperCase() || "ST";

  return (
    <section className="page-content profile-page">
      <div className="page-intro">
        <div>
          <p className="eyebrow">Account</p>
          <h2>Store profile</h2>
          <p className="muted">Manage your store details and account.</p>
        </div>
      </div>

      <article className="profile-card panel-card">
        <div className="profile-photo-section">
          <div className="profile-avatar">
            {draftImage ? (
              <img src={draftImage} alt={`${draftName} profile`} />
            ) : (
              <span>{initials}</span>
            )}
          </div>
          <GenericButton
            variant="secondary"
            onClick={() => imageInputRef.current?.click()}
            disabled={isReadingImage || isSaving}
          >
            {isReadingImage ? "Loading photo..." : "Change profile photo"}
          </GenericButton>
          <input
            ref={imageInputRef}
            className="profile-file-input"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={handleImageChange}
            aria-label="Choose profile photo"
            tabIndex={-1}
          />
        </div>

        <form className="profile-form" onSubmit={handleSubmit}>
          <label className="form-field">
            <span>Store name</span>
            <GenericInput
              type="text"
              autoComplete="organization"
              maxLength={150}
              value={draftName}
              disabled={isSaving}
              onChange={(event) => {
                setDraftName(event.target.value);
                setError("");
                setStatus("");
              }}
            />
          </label>
          <div className="form-field profile-email-field">
            <span>Email address</span>
            <div>{account.email}</div>
          </div>

          <p className="profile-save-note">
            Your store name and profile photo are saved to your account.
          </p>
          <Banner message={error} />
          <Banner message={status} variant="success" />

          <div className="profile-actions">
            <GenericButton
              variant="secondary"
              onClick={handleCancel}
              disabled={isReadingImage || isSaving}
            >
              Discard changes
            </GenericButton>
            <GenericButton
              type="submit"
              disabled={isReadingImage || isSaving}
            >
              {isSaving ? "Saving..." : "Save changes"}
            </GenericButton>
          </div>
        </form>

        <div className="profile-signout">
          <div>
            <strong>Sign out</strong>
            <p>Sign out of your store account on this device.</p>
          </div>
          <GenericButton variant="secondary" onClick={onSignOut}>
            Log out
          </GenericButton>
        </div>
      </article>
    </section>
  );
}

export default Profile;
