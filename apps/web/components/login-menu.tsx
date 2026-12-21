"use client";

import type { RealmDescriptor } from "@villages/shared";

export type LoginMenuProps = {
  nickname: string;
  realms: RealmDescriptor[];
  selectedRealmId: string;
  token: string;
  error: string | null;
  onNicknameChange: (value: string) => void;
  onRealmChange: (realmId: string) => void;
  onConnect: () => void;
};

export function LoginMenu({
  nickname,
  realms,
  selectedRealmId,
  token,
  error,
  onNicknameChange,
  onRealmChange,
  onConnect,
}: LoginMenuProps) {
  return (
    <>
      <div className="field">
        <label htmlFor="nickname">Nickname</label>
        <input
          id="nickname"
          data-testid="nickname-input"
          value={nickname}
          onChange={(event) => onNicknameChange(event.target.value)}
          placeholder="Enter your nickname"
        />
      </div>
      <div className="field">
        <label htmlFor="realm">Realm</label>
        <select
          id="realm"
          data-testid="realm-select"
          value={selectedRealmId}
          onChange={(event) => onRealmChange(event.target.value)}
        >
          {realms.map((realm) => (
            <option key={realm.id} value={realm.id}>
              {realm.name}
            </option>
          ))}
        </select>
      </div>
      {token ? (
        <div className="token-box" data-testid="token-box">
          <strong>Stored token</strong>
          <div>{token}</div>
        </div>
      ) : null}
      {error ? <div className="error-box">{error}</div> : null}
      <div className="actions">
        <button className="primary-button" data-testid="connect-button" onClick={onConnect}>
          Enter realm
        </button>
      </div>
    </>
  );
}
