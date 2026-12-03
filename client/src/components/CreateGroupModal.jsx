
import { Search, Users, ArrowLeft, LoaderCircle } from "lucide-react";
import Avatar from "./Avatar.jsx";
import { sameId } from "../utils/chatHelpers.js";

export default function CreateGroupModal({
  open,
  setOpen,
  groupName,
  setGroupName,
  newSearch,
  setNewSearch,
  searchResults,
  user,
  selectedMemberIds,
  setSelectedMemberIds,
  savingGroup,
  handleCreateGroup,
}) {
  if (!open) return null;

  const availablePeople = searchResults.filter(
    (person) => !sameId(person.id, user.id)
  );

  return (
    <main className="create-group-page">
      <form className="create-group-form" onSubmit={handleCreateGroup}>
        <header className="create-group-header">
          <button
            type="button"
            className="create-group-back"
            aria-label="Back"
            onClick={() => setOpen(false)}
            disabled={savingGroup}
          >
            <ArrowLeft size={22} />
          </button>
          <div>
            <span className="create-group-eyebrow">
              BRING PEOPLE TOGETHER
            </span>
            <h1>Create a group</h1>
          </div>
        </header>

        <div className="create-group-scroll">
          <section className="create-group-content">
            <label className="create-group-field">
              <span>Group name</span>
              <input
                value={groupName}
                onChange={(event) => setGroupName(event.target.value)}
                placeholder="e.g. Frontend Team"
                minLength={2}
                maxLength={50}
                required
                disabled={savingGroup}
              />
            </label>

            <label className="create-group-field">
              <span>Who can add members?</span>
              <select
                name="memberAddPolicy"
                defaultValue="admins"
                disabled={savingGroup}
              >
                <option value="admins">Admins only</option>
                <option value="members">Anyone in the group</option>
              </select>
            </label>

            <div className="create-group-section-heading">
              <h2>Choose people</h2>
              <p>Search and select the people you want to add to your group.</p>
            </div>

            <label className="search-box create-group-search">
              <Search size={18} aria-hidden="true" />
              <input
                value={newSearch}
                onChange={(event) => setNewSearch(event.target.value)}
                placeholder="Search username or email"
                aria-label="Search people"
                disabled={savingGroup}
              />
            </label>

            <div className="create-group-people">
              {availablePeople.map((person) => {
                const selected = selectedMemberIds.some(
                  (id) => sameId(id, person.id)
                );

                return (
                  <label
                    className="create-group-person"
                    key={person.id}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      disabled={savingGroup}
                      onChange={(event) => {
                        setSelectedMemberIds((previous) =>
                          event.target.checked
                            ? [...previous, person.id]
                            : previous.filter(
                                (id) => !sameId(id, person.id)
                              )
                        );
                      }}
                    />

                    <Avatar name={person.username} photo={person.profilePicture} />

                    <span className="create-group-person-copy">
                      <strong>{person.username}</strong>
                      <small>{person.email}</small>
                    </span>
                  </label>
                );
              })}

              {availablePeople.length === 0 && (
                <div className="create-group-empty">
                  <Users size={25} />
                  <strong>No people found</strong>
                  <span>Try another username or email.</span>
                </div>
              )}
            </div>
          </section>
        </div>

        <footer className="create-group-footer">
          <span className="create-group-selection-count">
            {selectedMemberIds.length} member(s) selected
          </span>

          <button
            type="submit"
            className="create-chat-submit create-group-submit"
            disabled={savingGroup || selectedMemberIds.length === 0}
          >
            {savingGroup ? (
              <>
                <LoaderCircle className="spin" size={18} />
                Creating group...
              </>
            ) : (
              <>
                <Users size={18} />
                Create Group
              </>
            )}
          </button>
        </footer>
      </form>
    </main>
  );
}
