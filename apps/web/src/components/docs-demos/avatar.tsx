import { Blockie } from "@cropskit/ui";

export const Avatar = ({ address }: { address: string }) => (
  <span className="avatar">
    <Blockie address={address} />
  </span>
);
