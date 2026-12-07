/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          dark: '#071E27', // fill_C12923
          blue: '#003178', // fill_LG1UON
          lightBlue: '#D9E2FF', // fill_UKY0NX
          midBlue: '#A1BBFF', // fill_BPNQK5
          bg: '#F3FAFF', // fill_SRNTFU
        },
        ui: {
          text: '#434652', // fill_7DY83O
          border: '#C3C6D4', // fill_0H9U3H
          inputBg: '#CFE6F2', // fill_DZKPWM
          inputHover: '#DBF1FE', // fill_VUITYP
          placeholder: '#737783', // fill_WDWL7A
          danger: '#720009', // fill_D075OS
          warning: '#EAB308', // fill_CUMVBL
          success: '#1B6D24', // fill_K1WJIA
        }
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
      }
    },
  },
  plugins: [],
}
