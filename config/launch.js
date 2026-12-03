/**
 * Vectra - launch scope
 * The app is open to one faculty for now. Other faculties and levels are hidden
 * by the API until they are added here.
 */

const LAUNCH = {
  universityId: 'oau',
  facultyId: 'oau-fac_sci', // Faculty of Science, Obafemi Awolowo University
  departmentIds: [
    'oau-dept_chem',    // Chemistry
    'oau-dept_phy',     // Physics
    'oau-dept_geol',    // Geology
    'oau-dept_math',    // Mathematics
    'oau-dept_sta',     // Statistics
    'oau-dept_micro',   // Microbiology
    'oau-dept_bio',     // Biochemistry
    'oau-dept_bot',     // Botany
    'oau-dept_zoo',     // Zoology
  ],
  levels: ['Part 1', 'Part 2', 'Part 3', 'Part 4'],
};

module.exports = { LAUNCH };
