import { ArrowRight, Check, LogOut, PencilLine, UsersRound, X } from "lucide-react";

export default function AppDialogs({
  modal,
  activeConversation,
  user,
  userInitial,
  contactId,
  contactNote,
  contactError,
  isAddingContact,
  contactName,
  onClose,
  onContactIdChange,
  onContactNoteChange,
  onAddContact,
  onContactNameChange,
  onRenameContact,
  onRemoveContact,
  onCopyUserId,
  onLogout,
}) {
  if (!modal) return null;

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <button className="modal-close focus-ring" aria-label="Close dialog" onClick={onClose}><X size={17} /></button>
        {modal === "add-contact" ? <>
          <div className="modal-icon"><UsersRound size={19} /></div>
          <h2 id="modal-title" className="mt-4 font-display text-xl font-bold tracking-[-.04em]">Add a conversation</h2>
          <p className="mt-1.5 text-sm leading-6 text-[#77857c]">Enter their account UUID. Their username will be loaded from your chat server.</p>
          <form className="mt-6" onSubmit={onAddContact}>
            <label className="form-label" htmlFor="contact-id">Account UUID</label>
            <input id="contact-id" className="form-input font-mono" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" value={contactId} onChange={(event) => onContactIdChange(event.target.value)} required autoCapitalize="off" autoCorrect="off" spellCheck="false" />
            <label className="form-label mt-4" htmlFor="contact-note">Relationship <span className="font-normal text-[#a0aaa3]">· optional</span></label>
            <input id="contact-note" className="form-input" placeholder="Friend, family, colleague…" value={contactNote} onChange={(event) => onContactNoteChange(event.target.value)} />
            {contactError && <p className="form-error" role="alert">{contactError}</p>}
            <button className="modal-primary mt-6 w-full" type="submit" disabled={isAddingContact}>{isAddingContact ? "Looking up account…" : "Load conversation"} {!isAddingContact && <ArrowRight size={16} />}</button>
          </form>
        </> : modal === "rename-contact" ? <>
          <div className="modal-icon"><PencilLine size={19} /></div>
          <h2 id="modal-title" className="mt-4 font-display text-xl font-bold tracking-[-.04em]">Edit contact name</h2>
          <p className="mt-1.5 text-sm leading-6 text-[#77857c]">This display name is saved on this device only.</p>
          <form className="mt-6" onSubmit={onRenameContact}>
            <label className="form-label" htmlFor="rename-contact">Display name</label>
            <input id="rename-contact" autoFocus className="form-input" value={contactName} onChange={(event) => onContactNameChange(event.target.value)} maxLength={60} required />
            {contactError && <p className="form-error" role="alert">{contactError}</p>}
            <div className="mt-6 flex gap-2"><button type="button" className="modal-secondary flex-1" onClick={onClose}>Cancel</button><button className="modal-primary flex-1" type="submit">Save name <Check size={15} /></button></div>
          </form>
        </> : modal === "remove-contact" ? <>
          <div className="modal-icon modal-icon-warn"><X size={19} /></div>
          <h2 id="modal-title" className="mt-4 font-display text-xl font-bold tracking-[-.04em]">Remove this contact?</h2>
          <p className="mt-1.5 text-sm leading-6 text-[#77857c]">{activeConversation?.name} will be removed from this device. Messages remain on the server and can be loaded again by adding their UUID.</p>
          <div className="mt-6 flex gap-2"><button className="modal-secondary flex-1" onClick={onClose}>Keep contact</button><button className="modal-danger flex-1" onClick={onRemoveContact}>Remove contact</button></div>
        </> : <>
          <div className="profile-avatar mx-auto h-14 w-14 text-lg">{userInitial}</div>
          <h2 id="modal-title" className="mt-4 text-center font-display text-xl font-bold tracking-[-.04em]">{user.username}</h2>
          <p className="mt-1 text-center text-sm text-[#87928b]">{user.email}</p>
          <div className="account-id-card mt-5 text-left"><p className="text-[10px] font-bold uppercase tracking-[.13em] text-[#9ba49e]">Your account UUID</p><p className="mt-2 break-all font-mono text-[10px] leading-5 text-[#536259]">{user.id}</p><button className="mt-2 text-[10px] font-bold text-moss" onClick={onCopyUserId}>Copy UUID</button></div>
          <button className="modal-secondary mt-4 w-full" onClick={onLogout}><LogOut size={15} /> Sign out</button>
        </>}
      </section>
    </div>
  );
}
