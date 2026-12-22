/** The Patchbay mark, small cut: no zones or dots, which turn to mush at this size. */
export const BrandMark = ({ dark }: { dark: boolean }) => (
  <svg width="24" height="24" viewBox="0 0 1024 1024" aria-hidden="true">
    {dark ? (
      <><rect width="1024" height="1024" rx="232" fill="#0E1729"/><path d="M512 512C404 435 364 333 256 256M512 512C404 589 364 691 256 768M512 512C620 435 660 333 768 256M512 512C620 589 660 691 768 768" fill="none" stroke="#E3ECFD" strokeWidth="92" strokeLinecap="round"/><rect x="368" y="368" width="288" height="288" rx="92" fill="#E3ECFD"/><circle cx="256" cy="256" r="148" fill="#2E9BFF"/><circle cx="768" cy="256" r="148" fill="#A259FF"/><circle cx="256" cy="768" r="148" fill="#22DDAA"/><circle cx="768" cy="768" r="148" fill="#FFAE33"/></>
    ) : (
      <><rect width="1024" height="1024" rx="232" fill="#FFFFFF"/><path d="M512 512C404 435 364 333 256 256M512 512C404 589 364 691 256 768M512 512C620 435 660 333 768 256M512 512C620 589 660 691 768 768" fill="none" stroke="#22306F" strokeWidth="92" strokeLinecap="round"/><rect x="368" y="368" width="288" height="288" rx="92" fill="#22306F"/><circle cx="256" cy="256" r="148" fill="#0A84FF"/><circle cx="768" cy="256" r="148" fill="#8B2CF5"/><circle cx="256" cy="768" r="148" fill="#10CF9B"/><circle cx="768" cy="768" r="148" fill="#FF9F1C"/></>
    )}
  </svg>
);
