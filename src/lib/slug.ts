/** Text as an id: lowercase letters and digits, with a hyphen for each run of anything else. */
const slug = (text: string) =>
  text
    .toLowerCase()
    .replaceAll(/[^\da-z]+/g, "-")
    .replaceAll(/^-|-$/g, "");

export default slug;
